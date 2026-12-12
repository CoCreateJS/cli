#!/usr/bin/env node

// Report the CLI version before loading configuration or command handlers.
const argv = process.argv.slice(2);
if (argv[0] === "--version" || argv[0] === "-v") {
	console.log(require("../package.json").version);
	process.exit(0);
}

// Resolve native help before loading configuration or repository handlers.
const helpArguments = [];
for (let i = 0; i < argv.length; i++) {
    if (["--directory", "-d", "--config", "-c"].includes(argv[i])) {
        i++;
    } else if (!["--self", "-s"].includes(argv[i])) {
        helpArguments.push(argv[i]);
    }
}
const isHelp = value => value === "--help" || value === "-h";
if (isHelp(helpArguments[0]) || isHelp(helpArguments[1])) {
    const help = require("./commands/--help");
    const name = isHelp(helpArguments[0]) ? helpArguments[1] : helpArguments[0];
    const globalHelp = isHelp(helpArguments[0]);
    if (globalHelp || help.discoverCommands().includes(name)) {
        try {
            if (!help(name)) {
                console.error("Unknown native command: " + name);
                process.exitCode = 1;
            }
        } catch (error) {
            console.error("Help unavailable: " + error.message);
            process.exitCode = 1;
        }
        return;
    }
}

// Import necessary modules for path operations, file system operations, and more
const path = require("path");
const readline = require("readline");
const execute = require("./core/execute");
const addMeta = require("./core/addMeta");
const cloneConfig = require("./core/cloneConfig");
const { color } = require("./core/fonts");
const { getConfig } = require("./core/getConfig");
const fsp = require('fs').promises;

// Configuration object for storing options
let config = {};

// Define available command-line options
const availableOptions = {
    "--self": { key: "self", type: "boolean" },
    "-s": { key: "self", type: "boolean" },
    "--directory": { key: "directory", type: "string" },
    "-d": { key: "directory", type: "string" },
    "--config": { key: "config", type: "string" },
    "-c": { key: "config", type: "string" }
};

const options = {};
const commandParts = [];
const commandArguments = [];
for (let i = 0; i < argv.length; i++) {
    let option = availableOptions[argv[i]];
    if (option) {
        if (option.type === "boolean") {
            options[option.key] = true;
        } else if (option.type === "string") {
            options[option.key] = argv[i + 1];
            argv.splice(i + 1, 1);
        }
    } else {
        commandArguments.push(argv[i]);
        if (argv[i].match(/[\s'"]/)) {
            commandParts.push(`'${argv[i].replace(/'/g, "\\'")}'`);
        } else {
            commandParts.push(argv[i]);
        }
    }
}

let command = commandParts.join(" ");

/**
 * Main function to execute commands across repositories.
 * @param {Object} config - The configuration object.
 * @param {Object} options - CLI options/flags.
 */
async function main(config = {}, options, sourceConfigSnapshot) {
    let directory = options["directory"] || process.cwd();
    
    // Check if any repository targets exist in the configuration
    if (!config.repositories && !config.modules && !config.storages && !config.plugins && !config.projects) {
        let configString = options["config"];
        if (configString) {
            try {
                config = JSON.parse(configString);
                console.warn(
                    `${color.yellow}using supplied JSON configuration${color.reset}`
                );
            } catch (error) {
                directory = configString;
                config = await getConfig(directory);
            }
        } else {
            config = await getConfig(directory);
        }

        if (!config.configPath) {
            const packageJson = await getConfig(directory, "package.json");
            if (packageJson.configPath) {
                config.configPath = packageJson.configPath;
                const repoUrl =
                    packageJson.repository && packageJson.repository.url.substring(12);
                
                // Fallback to old format if reading strictly from an old package.json pointer
                config.repositories = [
                    {
                        path: packageJson.configPath,
                        repo: repoUrl,
                        entry: packageJson.main
                    }
                ];
            } else {
                console.warn(
                    `${color.yellow}CoCreate.config.js not found. Generating a new one...${color.reset}`
                );

                const templatePath = path.resolve(__dirname, './core/config.template.js');
                let templateConfig;
                try {
                    templateConfig = require(templatePath);
                } catch (e) {
                    console.error(`${color.red}Error loading config.template.js:`, e, color.reset);
                    process.exit(1);
                }
                
                // Customize the template with repository information from package.json
                const currentRepoPath = '.'; // Current directory where config is generated
                const repoUrl = packageJson.repository && packageJson.repository.url ? packageJson.repository.url.substring(packageJson.repository.url.indexOf('://') + 3) : '';
                const projectName = packageJson.name || 'current';

                // Use the new projects format for auto-generation
                templateConfig.projects = {
                    [projectName]: {
                        path: currentRepoPath,
                        repo: repoUrl,
                        exclude: ["git"]
                    }
                };
                
                // Set initial organizationId and key from environment or placeholders
                templateConfig.organizationId = process.env.organizationId || "YOUR_ORGANIZATION_ID";
                templateConfig.apiKey = process.env.apiKey || "YOUR_API_KEY";
                
                // Resolve host domain if available from environment variable HOST_DOMAIN
                if (process.env.host_domain) {
                    templateConfig.host = templateConfig.host || { $branch: {} };
                    templateConfig.host.$branch = templateConfig.host.$branch || {};
                    templateConfig.host.$branch.master = `wss://${process.env.host_domain}`;
                    templateConfig.host.$branch.dev = `wss://dev.${process.env.host_domain}`;
                    templateConfig.host.$branch.test = `wss://test.${process.env.host_domain}`;
                }

                const newConfigPath = path.join(directory, 'CoCreate.config.js');
                const configContent = `module.exports = ${JSON.stringify(templateConfig, null, 2)};`;

                await fsp.writeFile(newConfigPath, configContent);

                console.log(`${color.green}Generated CoCreate.config.js at ${newConfigPath}${color.reset}`);

                // Use the newly generated template config
                config = templateConfig;
                config.configPath = newConfigPath; // Ensure configPath is set to the new file
            }
        }
    }

    directory = path.dirname(config.configPath);
    console.warn(
        `${color.yellow}using config ${config.configPath} ${color.reset}`
    );

    // Preserve the loaded config for commands that need the authored values.
    // Metadata enrichment and CLI flags operate on a separate working copy.
    const sourceConfig = sourceConfigSnapshot || cloneConfig(config);
    config = cloneConfig(config);

    config.hideMessage = false;

    // Add metadata to traditional repositories
    if (config.repositories && config.repositories.length) {
        config.repositories = await addMeta(config.repositories, [], directory);
    }

    // Add metadata to modules
    if (config.modules) {
        const moduleRepos = Object.values(config.modules).filter(r => typeof r === 'object' && r !== null && r.path);
        if (moduleRepos.length) {
            await addMeta(moduleRepos, [], directory);
        }
    }

    // Add metadata to storage repositories
    if (config.storages) {
        const storageRepos = Object.values(config.storages).filter(r => typeof r === 'object' && r !== null && r.path);
        if (storageRepos.length) {
            await addMeta(storageRepos, [], directory);
        }
    }

    // Add metadata to plugins with a local repository path
    if (config.plugins) {
        const pluginRepos = Object.values(config.plugins).filter(r => typeof r === 'object' && r !== null && r.path);
        if (pluginRepos.length) {
            await addMeta(pluginRepos, [], directory);
        }
    }

    // Add metadata to projects
    if (config.projects) {
        const projectRepos = Object.values(config.projects).filter(r => typeof r === 'object' && r !== null && r.path);
        if (projectRepos.length) {
            await addMeta(projectRepos, [], directory);
        }
    }

    // Execute the command across targeted repositories/modules/projects
    const failed = await execute(command, config, sourceConfig, commandArguments);

    // Handle any failed command executions
    if (failed && failed.length > 0) {
        console.log(
            color.red +
                "\n **************** failures **************** " +
                color.reset
        );
        for (const failure of failed) {
            console.log(
                color.red + `${failure.name || failure.path}: ${failure.error}` + color.reset
            );
        }

        // Prompt user to retry failed commands
        await promptRetry(failed, config, options, sourceConfig);
    }
}

/**
 * Prompt the user to retry failed commands.
 * @param {Array} failed - List of failed commands.
 * @param {Object} config - Configuration object.
 * @param {Object} options - CLI options.
 */
async function promptRetry(failed, config, options, sourceConfig) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    rl.question(
        "Do you want to retry the failed commands? (yes/no): ",
        async (answer) => {
            rl.close();
            if (answer.toLowerCase() === "yes" || answer.toLowerCase() === "y") {
                const retrySourceConfig = cloneConfig(sourceConfig);
                retrySourceConfig.repositories = cloneConfig(failed);
                delete retrySourceConfig.modules;
                delete retrySourceConfig.storages;
                delete retrySourceConfig.plugins;
                delete retrySourceConfig.projects;

                // Ensure we only retry the failed ones by clearing existing groups
                config.repositories = failed;
                delete config.modules;
                delete config.storages;
                delete config.plugins;
                delete config.projects;
                await main(config, options, retrySourceConfig);
            } else {
                process.exit(0);
            }
        }
    );
}

// Call the main function with initial configuration
main(config, options);
