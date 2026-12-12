const addMeta = require("../addMeta");

module.exports = async function (repos, args) {
	let failed = [];
	try {
		let cloneFailed = await require("./clone.js")(repos, args);
		if (cloneFailed && cloneFailed.length) failed.push(...cloneFailed);

		repos = await addMeta(repos, failed);

		let linkFailed = await require("./link.js")(repos, args);
		if (linkFailed && linkFailed.length) failed.push(...linkFailed);
	} catch (err) {
		console.error(err);
		failed.push({ name: "general", error: err.message });
	}
	return failed;
};

module.exports.help = function () {
    return {
        description: "Clone missing configured repositories, refresh repository metadata and link local packages.",
        usage: "coc install [--package-manager | --symlink]",
        arguments: [],
        options: [
            { name: "--package-manager", description: "Use the detected package manager's linking commands." },
            { name: "--symlink", description: "Force direct symlinking when the detected package manager uses node_modules." }
        ],
        examples: ["coc install", "coc install --package-manager", "coc install --symlink"],
        notes: [
            "Runs clone, metadata refresh and link in that order.",
            "Options are forwarded to the underlying commands.",
            "Defaults to direct linking for node_modules-based package managers and package-manager linking otherwise.",
            "If both linking flags are supplied, --package-manager takes precedence.",
            "This command does not independently run a package-manager install."
        ]
    };
};
