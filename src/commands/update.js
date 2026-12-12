// Import necessary modules
let fs = require("fs"); // File system module
const path = require("path"); // Path module for handling file paths
const util = require("node:util"); // Utility module for different helper functions
const exec = util.promisify(require("node:child_process").exec); // Promisified version of exec
const createSpinner = require("../core/spinner"); // Import custom spinner module

// Initialize variables to use throughout the module update process
let manifestPaths = [], // Array to store paths to package.json files
	latestRanges = {}, // Latest published CoCreate dependency ranges
	failed = []; // Array to track any failures that occur

let versionRequests = new Map(); // A map to cache promises for fetching versions

/**
 * Updates CoCreate dependency ranges across configured repositories.
 * @param {Array} repos - An array of repository objects containing `absolutePath`.
 * @param {Object} args - Additional arguments for the update process (not used here but passed for potential future use).
 * @returns {Promise<Array>} - Resolves with the list of failed update attempts.
 */
module.exports = async function update(repos, args) {
	manifestPaths = repos.map((o) => path.resolve(o.absolutePath, "package.json"));

	// Start a spinner to indicate progress
	const spinner = createSpinner({
		prefix: "Fetching latest published CoCreate dependency versions"
	});

	// Trigger version fetching for each package.json path
	for (let filePath of manifestPaths) {
		fetchLatestVersions(filePath);
	}

	// Await the resolution of all version fetching promises
	await Promise.all(versionRequests.values());

	// Build caret ranges from fetched registry versions
	for (let [key, promise] of versionRequests) {
		const version = await promise;
		if (version) {
			latestRanges[key] = `^${version}`;
		}
	}

	// End spinner as fetching process is complete
	spinner.end();

	// Update each package.json with new version data
	for (let filePath of manifestPaths) {
		updateDependencyRanges(filePath);
	}

	console.log("Completed updating CoCreate dependency ranges.");
	return failed;
};

/**
 * Fetches the latest versions of dependencies listed in a package.json file.
 * @param {string} filePath - The path to the package.json file.
 */
function fetchLatestVersions(filePath) {
	if (fs.existsSync(filePath)) {
		let object = require(filePath); // Load JSON content
		const dependencies = object.dependencies || {}; // Current dependencies
		const devDependencies = object.devDependencies || {}; // Current devDependencies
		const allDependencies = { ...dependencies, ...devDependencies }; // Combine both

		// Iterate over each dependency
		for (const key of Object.keys(allDependencies)) {
			// Check and process only @cocreate/ prefixed packages
			if (key.startsWith("@cocreate/") && !versionRequests.has(key)) {
				const promise = exec(`npm view ${key} version`)
					.then((versionObj) => versionObj.stdout.trim())
					.catch((error) => {
						failed.push({ name: key, error: error.message });
						console.error(
							`Failed fetching version for ${key}: ${error.message}`
						);
						return null;
					});
				versionRequests.set(key, promise);
			}
		}
	} else {
		const errorMessage = `Path doesn't exist: ${filePath}`;
		failed.push({
			name: "fetch dependency versions",
			error: errorMessage
		});
		console.error(errorMessage);
	}
}

/**
 * Updates the package.json file with the latest module versions.
 * @param {string} filePath - The path to the package.json file.
 */
function updateDependencyRanges(filePath) {
	if (fs.existsSync(filePath)) {
		delete require.cache[require.resolve(filePath)];
		const object = require(filePath);

		if (object) {
			const dependencies = object.dependencies || {};
			const devDependencies = object.devDependencies || {};
			const allDependencies = { ...dependencies, ...devDependencies };

			let updated = false;
			let newObject = { ...object };

			for (let key of Object.keys(allDependencies)) {
				if (!key.startsWith("@cocreate/")) continue;
				const currentVersion = allDependencies[key];
				const latestVersion = latestRanges[key];

				if (latestVersion && latestVersion !== currentVersion) {
					if (dependencies[key]) {
						newObject.dependencies[key] = latestVersion;
					}
					if (devDependencies[key]) {
						newObject.devDependencies[key] = latestVersion;
					}

					updated = true;
					console.log(
						`Updated ${key} from ${currentVersion} to ${latestVersion} in ${filePath}.`
					);
				} else {
					if (latestVersion === null) {
						console.log(
							`Could not update ${key}: failed to fetch its latest published version.`
						);
					} else {
						console.log(
							`Skipped ${key}; its dependency range is already current: ${currentVersion}.`
						);
					}
				}
			}

			if (updated) {
				fs.writeFileSync(filePath, JSON.stringify(newObject, null, 2));
				console.log(`Updated ${filePath} successfully.`);
			}
		}
	} else {
		const errorMessage = `Path doesn't exist: ${filePath}`;
		failed.push({
			name: "update dependency ranges",
			error: errorMessage
		});
		console.error(errorMessage);
	}
}

module.exports.help = function () {
	return {
		description: "Update configured CoCreate dependency ranges to the latest published versions.",
		usage: "coc update",
		arguments: [],
		options: [],
		examples: ["coc update"],
		notes: [
			"Checks @cocreate/ packages in dependencies and devDependencies using npm registry lookups.",
			"Rewrites differing dependency ranges in package.json to caret ranges based on the latest published versions.",
			"Can replace non-registry references such as workspace, file or link dependencies.",
			"Does not install packages or update lockfiles directly.",
			"No command-specific arguments or options are used."
		]
	};
};
