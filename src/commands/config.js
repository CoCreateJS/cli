module.exports = async function (repos, args = [], projectConfig = {}) {
    const { default: Config } = await import('@cocreate/config');
    const items = {};

    for (const argument of args) {
        const separator = argument.indexOf('=');
        const key = (separator < 0 ? argument : argument.slice(0, separator))
            .replace(/^--/, '');
        if (!key) throw new Error('Configuration keys cannot be empty.');

        if (separator < 0) {
            items[key] = { prompt: `Enter ${key}: ` };
        } else {
            items[key] = { value: argument.slice(separator + 1) };
        }
    }

    const resolved = await Config.prompt(items, true, true, projectConfig.configPath || 'CoCreate.config.js');
    const sensitiveKeys = new Set([
        'apikey', 'api_key', 'key', 'password', 'token', 'authorization',
        'clientsecret', 'secret', 'secretaccesskey', 'privatekey'
    ]);
    const output = JSON.stringify(resolved, (key, value) =>
        sensitiveKeys.has(key.toLowerCase()) ? '[redacted]' : value, 2);
    process.stdout.write(`${output}\n`);
    return resolved;
};

module.exports.help = function () {
    return {
        description: "Resolve or set CoCreate configuration values.",
        usage: "coc config [key[=value] ...]",
        arguments: [
            { name: "key[=value]", description: "Configuration key with an optional value." }
        ],
        options: [
            { name: "--<key>[=value]", description: "Alternative syntax for a dynamic configuration key." }
        ],
        examples: ["coc config host", "coc config --host=localhost"],
        notes: [
            "A bare key prompts when no configured value is available; key=value sets the supplied value.",
            "Resolved values are printed as JSON; credential values are redacted.",
            "Prompted or explicitly supplied values are saved through Config's global settings."
        ]
    };
};
