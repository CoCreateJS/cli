const fs = require("fs");
const path = require("path");

/**
 * Lists the local package name and version for configured repositories.
 * @param {Array<Object>} repos - Configured repositories with resolved paths.
 * @returns {Promise<Array<Object>>} Repository package metadata failures.
 */
module.exports = async function version(repos) {
	const packages = [];
	const failed = [];

	for (const repo of repos) {
		const packagePath = path.resolve(repo.absolutePath || repo.path, "package.json");
		if (!fs.existsSync(packagePath)) continue;

		try {
			const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
			if (!packageJson.name || !packageJson.version) {
				throw new Error("package.json must define both name and version");
			}

			packages.push({
				name: packageJson.name,
				version: packageJson.version,
				path: path.relative(process.cwd(), path.dirname(packagePath)) || "."
			});
		} catch (error) {
			failed.push({
				name: repo.name || repo.path,
				error: `Could not read package metadata at ${packagePath}: ${error.message}`
			});
		}
	}

	packages.sort((a, b) => a.name.localeCompare(b.name));
	if (packages.length) console.table(packages);
	else console.log("No package.json files found in configured repositories.");

	for (const failure of failed) {
		console.error(`${failure.name}: ${failure.error}`);
	}

	return failed;
};

module.exports.help = function () {
	return {
		description: "List local package names and versions across configured repositories.",
		usage: "coc version",
		arguments: [],
		options: [],
		examples: ["coc version"],
		notes: [
			"Reads local package.json files and displays package names, versions and relative repository paths.",
			"Sorts results by package name.",
			"Skips missing package.json files and reports invalid package metadata.",
			"Does not query the npm registry or modify files.",
			"Use coc --version or coc -v to display the CLI's own version instead."
		]
	};
};
