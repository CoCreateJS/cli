const fs = require("node:fs");
const path = require("node:path");

function discoverCommands() {
    return fs.readdirSync(path.join(__dirname, "../commands"), { withFileTypes: true })
        .filter(entry => entry.isFile() && entry.name.endsWith(".js") &&
            entry.name !== "index.js" && !entry.name.startsWith("-"))
        .map(entry => entry.name.slice(0, -3))
        .sort();
}

function getHelp(name) {
    const command = require(path.join(__dirname, "../commands", name + ".js"));
    if (typeof command.help !== "function") return null;
    return command.help();
}

function printEntries(title, entries) {
    if (!entries?.length) return;
    console.log("\n" + title + ":");
    for (const entry of entries) {
        console.log("  " + entry.name + "  " + entry.description);
    }
}

function help(name) {
    const commands = discoverCommands();
    if (name) {
        if (!commands.includes(name)) return false;
        const data = getHelp(name);
        if (!data) return false;
        console.log(data.description);
        console.log("\nUsage: " + data.usage);
        printEntries("Arguments", data.arguments);
        printEntries("Options", data.options);
        for (const [title, entries] of [["Examples", data.examples], ["Notes", data.notes]]) {
            if (!entries?.length) continue;
            console.log("\n" + title + ":");
            for (const entry of entries) console.log("  " + entry);
        }
        return true;
    }

    console.log("Usage: coc [global options] <command> [arguments]");
    printEntries("Global options", [
        { name: "--help, -h", description: "Show CLI or native command help." },
        { name: "--version, -v", description: "Show the CLI version (before the command)." },
        { name: "--self, -s", description: "Target the current repository." },
        { name: "--directory, -d <path>", description: "Set the configuration search directory." },
        { name: "--config, -c <value>", description: "Supply JSON configuration or a configuration location." }
    ]);
    const entries = [];
    let incomplete = false;
    for (const name of commands) {
        try {
            const data = getHelp(name);
            if (data) entries.push({ name, description: data.description });
        } catch (error) {
            incomplete = true;
            entries.push({ name, description: "Help unavailable: " + error.message });
        }
    }
    printEntries("Native commands", entries);
    console.log("\nUse coc <command> --help for details.");
    console.log("External commands are forwarded to configured repositories.");
    if (incomplete) process.exitCode = 1;
    return true;
}

module.exports = help;
module.exports.discoverCommands = discoverCommands;
