# CoCreate CLI

**A composable, JavaScript-native CLI framework and polyrepo automation engine.**

CoCreate CLI powers the CoCreate development environment, but its filesystem-based command architecture can be adapted to other projects, tools and workflows. Build your own command-line interface using ordinary JavaScript modules, reusable terminal utilities and configuration-driven execution, without maintaining a command registration table.

[![GitHub release](https://img.shields.io/github/v/release/CoCreateJS/cli?style=flat-square)](https://github.com/CoCreateJS/cli/releases)
[![License](https://img.shields.io/github/license/CoCreateJS/cli?style=flat-square)](LICENSE)

## Contents

- [Getting started](#getting-started)
- [Command architecture](#command-architecture)
- [Built-in commands](#built-in-commands)
- [Create your own commands](#create-your-own-commands)
- [Configuration and polyrepo execution](#configuration-and-polyrepo-execution)
- [Reusable engine utilities](#reusable-engine-utilities)
- [Repurpose the engine](#repurpose-the-engine)
- [Contributing and license](#contributing-and-license)

## Getting started

Install the CLI globally or as a development dependency:

```sh
npm install -g @cocreate/cli
# Or, inside a project:
npm install --save-dev @cocreate/cli
npx coc --help
```

```sh
coc --help
coc --version
coc interface --help
coc git status
```

General syntax:

```text
coc [global options] <command> [arguments]
```

| Global option | Purpose |
| --- | --- |
| `--help, -h` | Display global or native command help. |
| `--version, -v` | Display the CLI package version when placed first. |
| `--directory, -d <path>` | Set the configuration search directory. |
| `--config, -c <value>` | Supply a configuration location or JSON configuration. |
| `--self, -s` | Recognized current-repository selection flag; enforcement is not implemented in the current dispatcher. |

Use `coc <command> --help` for native command options. External command help is forwarded normally. Global options are reserved by the CLI parser; custom commands should avoid conflicting names.

## Command architecture

The engine and its command collection are separate concerns:

```text
src/
  index.js               CLI executable entry point
  postinstall.js         Installation lifecycle script
  core/
    execute.js           Native/external command dispatcher
    getConfig.js         Configuration discovery
    addMeta.js           Repository metadata
    cloneConfig.js       Configuration cloning
    config.template.js   Default configuration template
    fonts.js             Terminal styling
    spinner.js           Terminal animations
    spawn.js             Promise-based process execution
    help.js              Command discovery and help
    getOS.js             Operating system detection
    getPackageManager.js Package manager detection
  commands/
    config.js            Example native command
    interface.js         Example native command
    ...
```

A native command is a JavaScript file in `src/commands/`. Its filename determines the command name. The dispatcher loads the matching module and calls its exported function once with the selected repositories, arguments and source configuration. No manual registration is required.

When no matching native command exists, the engine forwards the command to configured repositories with an existing `package.json`. This enables Git, npm and other shell commands without implementing a wrapper for each one.

The CoCreate-specific commands below are the current command collection, not a fixed requirement of the engine. In a customized checkout, add, replace or remove application commands as needed. Help lives in core, independently of the command collection. The executable entry point is src/index.js.

## Built-in commands

| Command | Purpose | Usage |
| --- | --- | --- |
| `config` | Delegate configuration prompts to CoCreate Config. | `coc config host=localhost` |
| `db` | Execute local CoCreateDB operations. | `coc db request.json` |
| `delete` | Delete remote files or directories. | `coc delete /images/obsolete.png` |
| `docs` | Collect JSDoc and optionally render documentation. | `coc docs [--json]` |
| `download` | Download remote files or directories. | `coc download [target ...] [--site] [--destination <path>]` |
| `interface` | Discover machine-readable API and declarative interfaces. | `coc interface [--api or --declarative] [--client] [--server]` |
| `link` | Link local packages and workspace dependencies. | `coc link [--package-manager or --symlink]` |
| `outdated` | Report declared CoCreate versions that differ from the latest published versions. | `coc outdated` |
| `send` | Send a JSON execution envelope to a CoCreate server. | `coc send payload.json` |
| `template` | Copy configured template files to output directories. | `coc template [--clean] [--dry-run] [--verbose]` |
| `update` | Update CoCreate dependency ranges in package manifests. | `coc update` |
| `upload` | Upload local files and optionally watch or translate them. | `coc upload [path ...] [--watch] [--translate]` |
| `version` | List local package versions. | `coc version` |

### Configuration and package management

```sh
coc config host
coc config --host=localhost
coc link
coc link --package-manager
coc link --symlink
coc outdated
coc update
coc version
```

Configuration keys are dynamic and passed to `Config.prompt()`. A bare key such as `coc config host` prompts when no configured value is available; `coc config --host=localhost` supplies a value directly. Resolved values are printed as JSON, with credential values redacted. Entered or explicitly supplied values are saved through Config's global settings. Linking defaults to direct symlinks for node_modules-based package managers; Yarn Plug'n'Play uses root-level package-manager linking. Direct linking can replace existing package entries. Outdated compares declared versions against the latest registry versions, ignoring leading caret and tilde prefixes; update rewrites CoCreate dependency ranges and can replace local dependency references. Neither command installs packages or directly updates lockfiles. The version command reads local manifests; `coc --version` reports the CLI version instead.

### Documentation and interface discovery

```sh
coc docs
coc docs --json
coc interface
coc interface --api --server
coc interface --declarative --client
```

Docs collects JSDoc from configured modules, storages, plugins and repositories, with project/workspace fallback. It skips entries excluding `docs`. The source directory defaults to `src`; configure `documentation.sourceDirectory` and `documentation.private` as needed. HTML rendering requires configured documentation template, output and targets; JSON mode can also render HTML.

The JSON documentation dataset includes `type`, `schemaVersion`, `errors` and `modules`. Module records contain metadata, doclets, API records and declarative records. Use `@kind attribute` for declarative interfaces and `@environment client` or `@environment server` to describe availability.

Interface reuses the documentation collector to expose structured module interfaces for developers, applications, automation and AI agents. Both interface types and environments are included by default. API and declarative flags are mutually exclusive; client and server flags can be combined. It is a discovery interface, not an agent runtime or executable tool registry.

### Database and server operations

```sh
coc db '{"execute":"object.read","array":"files","filter":{"query":{"pathname":"/index.html"},"limit":1}}'
coc db request.json
cat request.json | coc db
coc send payload.json
cat payload.json | coc send
```

Both commands accept JSON inline, from a file or stdin. Local DB uses the platform organization configuration by default; an envelope can select another organization with `organizationId`. The disk directory defaults to `~/.cocreate/db`; override it using `db.path` or `COCREATE_DB_DIRECTORY`. Storage and database default to `production` and `app`. A direct document lookup can use `object.uuid`.

Local DB bypasses Socket authorization and waits for local persistence before returning. Use it only with appropriate filesystem access. Use send for requests through the running server, especially live database writes. Send requires host, organization and authentication configuration; API key or email/password authentication is supported. Recognized credential fields are redacted from responses.

### Files and templates

```sh
coc upload ./src
coc upload ./src --watch
coc upload ./src --translate
coc download /images
coc download --site --destination ./backup
coc delete /images/obsolete.png
coc template --clean --dry-run --verbose
```

Upload supports `-w` and `-t` aliases. Watch mode monitors one directory without an initial full upload and does not synchronize remote deletions. Download and delete infer a remote path from the current project directory when no target is supplied. **Delete is destructive and does not prompt for confirmation.**

Template uses a configuration object with shared `entry` and `output` paths, plus optional `files` selection. `files` can be one object or an array of copy passes; each pass can use `include` and `exclude` path lists (not globs). It skips symbolic links. Set top-level `generateUUIDs: true` to create a new Utils UUIDv7 for each UUID field in the selected files and replace matching references throughout the combined copied output. Legacy array configurations remain supported. `--clean` requests output cleanup subject to path safety checks; `--dry-run` (`-n`) previews without modifying files; `--verbose` (`-v`, after the command) reports skipped entries.

## Create your own commands

In a source checkout or customized distribution, create `src/commands/hello.js`:

```js
module.exports = async function (repos, args, config) {
    console.log("Hello " + (args[0] || "World"));
    return [];
};

module.exports.help = function () {
    return {
        description: "Print a greeting.",
        usage: "coc hello [name]",
        arguments: [
            { name: "name", description: "Name to greet." }
        ],
        options: [],
        examples: ["coc hello Frankie"],
        notes: ["Defaults to World."]
    };
};
```

From the CLI checkout, with dependencies installed and a valid project configuration:

```sh
node src/index.js hello Frankie
node src/index.js hello --help
node src/index.js --help
```

Or use `coc hello Frankie` when your customized binary is installed or linked.

### Command contract

- `repos`: array of selected repository objects, enriched with available metadata such as absolutePath, name and packageName. Missing packages can still be passed to native commands.
- `args`: array of command arguments after recognized global options are removed.
- `config`: source configuration snapshot, before working-copy metadata enrichment.
- Return an empty array for success, or repository failure objects containing a name/path and error message to participate in the engine's failure reporting and retry prompt.

The optional `.help()` function returns a description, usage, arguments, options, examples and notes. Help discovers top-level JavaScript files automatically, excluding index.js and filenames beginning with a hyphen. Commands without help metadata can execute but are omitted from the normal help listing. Keep help functions synchronous and free of side effects.

### Repository-aware commands

```js
const spawn = require("../core/spawn");

module.exports = async function (repos) {
    const failed = [];

    for (const repo of repos) {
        try {
            const code = await spawn("git", ["status", "--short"], {
                cwd: repo.absolutePath,
                stdio: "inherit"
            });

            if (code !== 0) {
                failed.push({ ...repo, error: "git status failed" });
            }
        } catch (error) {
            failed.push({ ...repo, error: error.message });
        }
    }

    return failed;
};
```

Save as `src/commands/status.js` to provide a custom status command. Unlike external forwarding, native commands control how and when they iterate repositories.

## Configuration and polyrepo execution

Create a `CoCreate.config.js` in the workspace root:

```js
module.exports = {
    modules: {
        core: { path: "./modules/core" },
        utils: { path: "./modules/utils", exclude: ["docs"] }
    },
    projects: {
        app: { path: "./app" }
    },
    template: {
        entry: "./app",
        output: "./app-template",
        generateUUIDs: true,
        files: { exclude: ["node_modules", ".git"] }
    }
};
```

The configuration loader searches upward from the selected directory for the nearest CoCreate.config.js. CommonJS and ESM default/named exports are supported. Repository paths are enriched relative to the configuration directory. The dispatcher combines entries with paths from `modules`, `storages`, `plugins`, `projects` and the legacy `repositories` array. An entry's `exclude` list excludes command names or command filenames, not filesystem patterns.

```sh
coc git status
coc git pull
coc npm run build
coc --directory ./workspace git status
coc --config ./workspace docs --json
```

External commands run sequentially in eligible repositories with inherited terminal output. Nonzero exit codes are collected for retry. Native commands take precedence over external commands of the same name. Run only trusted shell commands and load only trusted JavaScript configuration files.

The parser accepts JSON through --config, but standalone inline configuration and missing-config fallback paths should be validated before relying on them: the current execution path expects configPath metadata. Use an explicit workspace configuration for reliable operation.

## Reusable engine utilities

These helpers are available as internal CommonJS modules under src/core/ in a customized CLI checkout. They are not yet a separately versioned public engine API.

### Terminal styling

```js
const { color, background, font } = require("../core/fonts");

console.log(color.green + font.bold + "Success" + font.reset);
console.log(background.yellow + color.black + "Warning" + font.reset);
console.log(font.underline + color.cyan + "Details" + font.reset);
```

Both color and background provide black, red, green, yellow, blue, magenta, cyan, white and reset. Font provides bold, italic, underline, strikethrough, inverse and reset, plus terminal hyperlink escape-sequence helpers. Use font.reset to reset all styling. Rendering depends on terminal support.

### Spinners

```js
const spinner = require("../core/spinner");
const spawn = require("../core/spawn");

module.exports = async function () {
    const loading = spinner({
        type: "bouncingBall",
        milliseconds: 80,
        prefix: "Checking Node.js ",
        suffix: "",
        onComplete: () => process.stdout.write("\\r")
    });

    try {
        const code = await spawn(process.execPath, ["--version"], {
            stdio: "ignore"
        });
        return code === 0 ? [] : [{ name: "Node.js", error: "Check failed" }];
    } finally {
        loading.end();
    }
};
```

| Option | Default | Purpose |
| --- | --- | --- |
| type | dots | Animation pattern |
| milliseconds | 200 | Frame interval |
| prefix | Empty string | Text before the frame |
| suffix | Empty string | Text after the frame |
| onComplete | Carriage return | Callback when end() is called |

Patterns: `dots`, `bar`, `bouncingBall`, `wave`, `arrows`, `rotatingDots`, `horizontalBounce`. Unknown patterns fall back to dots. Call end() in finally to stop the interval even when a task fails. The default completion callback returns the cursor to the start of the line; it does not erase the line.

### Child processes

```js
const spawn = require("../core/spawn");

const code = await spawn("git", ["status"], {
    cwd: process.cwd(),
    stdio: "inherit"
});
```

The helper wraps Node.js child_process.spawn, resolves with the close event's exit code and rejects on process errors. Check the returned code; nonzero exits do not automatically reject. Prefer argument arrays without a shell for custom commands when shell features are unnecessary.

### Configuration and metadata helpers

| Module | Interface and responsibility |
| --- | --- |
| getConfig.js | getConfig(directory, filename?) loads the nearest configuration and adds path metadata; findClosestConfig(directory, filename) searches parent directories. |
| addMeta.js | addMeta(repos, failed, directory?) enriches repository objects with resolved paths and available package metadata. |
| cloneConfig.js | Clones configuration for separate source and working copies. |
| execute.js | execute(command, config, sourceConfig?, commandArguments?) dispatches native or external commands. |

## Repurpose the engine

CoCreate CLI is a starting point for custom developer tools, project automation, deployment utilities and domain-specific command-line applications.

Fork or copy the source, install dependencies, retain the core engine and replace the application-specific command modules. Change the package name and bin mapping in package.json to distribute your own executable. The package has no explicit main entry; the bin mapping selects src/index.js. Adapt the hardcoded coc help text and configuration filename/template to your application. Remove unused CoCreate dependencies and stale package metadata as appropriate.

The current implementation is a composable source-level framework, not yet a fully decoupled engine package with a configurable command directory or automatic discovery of commands from consuming projects. Installing the stock package does not make an arbitrary project's commands folder discoverable. The help handler remains in core when replacing commands; review configuration assumptions when adapting the engine to non-CoCreate projects.

## Contributing and license

See the [documentation](https://CoCreateJS.com/docs/cli), [issues](https://github.com/CoCreateJS/cli/issues), [pull requests](https://github.com/CoCreateJS/cli/pulls) and [releases](https://github.com/CoCreateJS/cli/releases). Run `npm test` in a development checkout.

Maintained by CoCreate LLC. Licensed under the [MIT License](LICENSE).
