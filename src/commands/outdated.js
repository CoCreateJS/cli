const path = require("path");
const util = require("node:util");
const execFile = util.promisify(require("node:child_process").execFile);
const semver = require("semver");
const createSpinner = require("../core/spinner");

const latestVersionRequests = new Map();

/**
 * Lists configured repositories whose CoCreate dependency ranges do not include
 * the latest published version.
 * @param {Array<Object>} repos - Configured repositories with resolved paths.
 * @returns {Promise<Array<Object>>} Registry lookup failures.
 */
module.exports = async function outdated(repos) {
	const dependenciesByRepo = [];
	const failed = [];
	const spinner = createSpinner({ prefix: "Checking latest CoCreate dependency versions" });

	for (const repo of repos) {
		const repoPath = repo.absolutePath || path.resolve(repo.path || ".");
		const packagePath = path.join(repoPath, "package.json");
		let packageJson;

		try {
			packageJson = require(packagePath);
		} catch (error) {
			if (error.code !== "MODULE_NOT_FOUND") {
				failed.push({
					name: repo.name || repo.path,
					error: `Could not read ${packagePath}: ${error.message}`
				});
			}
			continue;
		}

		const dependencies = {
			...packageJson.dependencies,
			...packageJson.devDependencies
		};
		for (const [name, range] of Object.entries(dependencies)) {
			if (!name.startsWith("@cocreate/")) continue;
			if (/^(workspace:|file:|link:|git\+|https?:)/.test(range)) continue;

			if (!latestVersionRequests.has(name)) {
				latestVersionRequests.set(name, fetchLatestVersion(name));
			}
			dependenciesByRepo.push({
				packageName: packageJson.name || repo.name || repo.path,
				repositoryPath: path.relative(process.cwd(), repoPath) || ".",
				dependency: name,
				current: range,
				latestVersion: latestVersionRequests.get(name)
			});
		}
	}

	const results = await Promise.all(
		dependenciesByRepo.map(async (item) => ({
			...item,
			latestVersion: await item.latestVersion
		}))
	);
	spinner.end();

	const outdatedPackages = [];
	for (const item of results) {
		if (item.latestVersion.error) {
			failed.push({
				name: item.dependency,
				error: item.latestVersion.error
			});
			continue;
		}

		let includesLatest;
		if (semver.validRange(item.current)) {
			includesLatest = semver.satisfies(item.latestVersion.version, item.current);
		} else {
			try {
				const currentResult = await execFile("npm", [
					"view",
					`${item.dependency}@${item.current}`,
					"version",
					"--json"
				]);
				includesLatest = parseVersion(currentResult.stdout) === item.latestVersion.version;
			} catch (error) {
				failed.push({
					name: item.dependency,
					error: error.stderr?.trim() || error.message
				});
				continue;
			}
		}

		if (!includesLatest) {
			outdatedPackages.push({
				package: item.packageName,
				dependency: item.dependency,
				current: item.current,
				latest: item.latestVersion.version,
				location: item.repositoryPath
			});
		}
	}

	if (outdatedPackages.length) {
		console.table(outdatedPackages);
	} else if (!failed.length) {
		console.log("All configured CoCreate dependency ranges include the latest published versions.");
	}

	for (const failure of failed) {
		console.error(`${failure.name}: ${failure.error}`);
	}

	return failed;
};

async function fetchLatestVersion(name) {
	try {
		const result = await execFile("npm", ["view", name, "version", "--json"]);
		return { version: parseVersion(result.stdout) };
	} catch (error) {
		return { error: error.stderr?.trim() || error.message };
	}
}

function parseVersion(output) {
	const parsed = JSON.parse(output);
	return Array.isArray(parsed) ? parsed[parsed.length - 1] : parsed;
}

module.exports.help = function () {
	return {
		description: "Report configured CoCreate dependency ranges that do not include the latest published versions.",
		usage: "coc outdated",
		arguments: [],
		options: [],
		examples: ["coc outdated"],
		notes: [
			"Checks @cocreate/ packages in dependencies and devDependencies.",
			"Uses npm registry lookups and compares published versions against declared dependency ranges, not installed versions.",
			"Skips workspace, file, link, git+ and HTTP(S) dependency references.",
			"Reports outdated ranges in a table and registry lookup failures separately.",
			"Does not modify package.json or install updates."
		]
	};
};
