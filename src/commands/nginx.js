const { createServer, deleteServer } = require("@cocreate/nginx");

module.exports = async function nginx(repos, args) {
	let failed = [];

	try {
		if (args.length) {
			if (args[0] === "create") {
				args.shift();
				await createServer(args);
			} else if (args[0] === "delete") {
				args.shift();
				await deleteServer(args);
			} else await createServer(args);
		}
	} catch (err) {
		failed.push({ name: "GENERAL", error: err.message });
		console.error(err.red);
	} finally {
		return failed;
	}
};

module.exports.help = function () {
	return {
		description: "Create or delete Nginx server configurations using @cocreate/nginx.",
		usage: "coc nginx [create | delete] [args ...]",
		arguments: [
			{ name: "create", description: "Create a server configuration (default action)." },
			{ name: "delete", description: "Delete a server configuration." },
			{ name: "args", description: "Arguments forwarded to the selected @cocreate/nginx operation." }
		],
		options: [],
		examples: ["coc nginx create <args>", "coc nginx delete <args>"],
		notes: [
			"With no arguments, performs no operation.",
			"When the first argument is neither create nor delete, forwards all arguments to createServer.",
			"Operation-specific arguments and options are handled by @cocreate/nginx."
		]
	};
};
