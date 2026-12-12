const Config = require('@cocreate/config')

module.exports = async function (repos, args) {
    let object = {}
    for (let arg of args) {
        arg = arg.split('=')
        if (arg[0].startsWith('--'))
            arg[0] = arg[0].substring(2)

        object[arg[0]] = { value: arg[1] }
    }

    await Config.prompt(object)

}

module.exports.help = function () {
    return {
        description: "Pass configuration keys and optional values to the CoCreate configuration prompt.",
        usage: "coc config [key[=value] ...]",
        arguments: [
            { name: "key[=value]", description: "Configuration key with an optional value." }
        ],
        options: [
            { name: "--<key>[=value]", description: "Alternative syntax for a dynamic configuration key." }
        ],
        examples: ["coc config host", "coc config --host=localhost"],
        notes: [
            "Configuration keys are dynamic; there is no fixed list of command-specific options.",
            "Arguments are forwarded to Config.prompt."
        ]
    };
};
