const file = require("@cocreate/file/node");
const path = require("path");
const fs = require("fs");
const { getConfig } = require("../core/getConfig");

module.exports = async function download(directory, args) {
	if (args && !Array.isArray(args)) args = [args];

	let destination;
	let downloadSite = false;
	const targets = [];
	for (let i = 0; args && i < args.length; i++) {
		if (args[i] === "--site") {
			downloadSite = true;
		} else if (args[i] === "--destination") {
			destination = args[++i];
			if (!destination) {
				throw new Error("--destination requires a path");
			}
		} else {
			targets.push(args[i]);
		}
	}
	if (downloadSite) targets.unshift("/");
	args = targets;

	directory = process.cwd();

	// Process targets
	if (!args || !args.length) {
		const CoCreateConfig = await getConfig(directory);
		if (CoCreateConfig && CoCreateConfig.configPath) {
			const projectRoot = path.dirname(CoCreateConfig.configPath);
			let rel = path.relative(projectRoot, process.cwd()).replace(/\\/g, '/');
			
			// In the DB, 'src' is the root, so we must remove 'src' from the relative path
			if (rel === 'src') {
				rel = '';
			} else if (rel.startsWith('src/')) {
				rel = rel.substring(4);
			} else if (rel === 'src') {
                rel = '';
            }

			let target = '/' + rel.replace(/^\/+/, '');
			
			await fetchAndWrite(CoCreateConfig, target);
		} else {
			console.log("Failed to read or parse CoCreate.config.js.");
		}
	} else {
		// When an explicit argument is given, resolve config but do NOT change CWD
		// so that the files are downloaded into the folder output was initiated from.
		const CoCreateConfig = await getConfig(directory);
		if (!CoCreateConfig || !CoCreateConfig.configPath) {
			console.log("Failed to read or parse CoCreate.config.js for authentication.");
			return;
		}

		for (let arg of args) {
			let targetPath = String(arg).replace(/\\/g, '/');
			
			// Just use the requested string directly as the DB path
			if (!targetPath.startsWith('/')) {
				targetPath = '/' + targetPath.replace(/^\/+/, '');
			}
			
			await fetchAndWrite(CoCreateConfig, targetPath);
		}
	}

	async function fetchAndWrite(CoCreateConfig, target) {
		try {
			if (typeof file.download !== 'function') {
				console.error('Download not supported: @cocreate/file exposes no download API.');
				return;
			}

			const downloaded = await file.download(
				CoCreateConfig,
				CoCreateConfig.configPath,
				target,
				{
					destination: destination
						? path.resolve(process.cwd(), destination)
						: undefined
				}
			);
			console.log('Downloaded:', downloaded && downloaded.length ? downloaded.length : 0, 'files for', target);
		} catch (err) {
			console.error('Download failed for', target, err);
		}
	}
};

module.exports.help = function () {
    return {
        description: "Download remote files or directories using the configured CoCreate file service.",
        usage: "coc download [target ...] [--site] [--destination <path>]",
        arguments: [
            { name: "target", description: "Remote database file or directory path. Multiple targets are supported." }
        ],
        options: [
            { name: "--site", description: "Include the remote root (/) as a download target." },
            { name: "--destination <path>", description: "Set the local destination, resolved relative to the current working directory." }
        ],
        examples: ["coc download", "coc download /images", "coc download --site --destination ./backup"],
        notes: [
            "Without targets or --site, derives the remote path from the current directory relative to the project root, removing the leading src directory.",
            "Explicit targets are normalized to remote paths beginning with a slash.",
            "Requires project configuration and a file service exposing download."
        ]
    };
};
