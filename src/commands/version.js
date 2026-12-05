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
