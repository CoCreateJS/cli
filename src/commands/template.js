const fs = require("fs");
const path = require("path");
const { getConfig } = require("../core/getConfig");

const fsp = fs.promises;

function normalizePath(value) {
    if (!value) return "";
    return String(value).replace(/\\/g, "/");
}

function matchesPath(filename, pattern) {
    const relativePath = path.relative(pattern, filename);
    return relativePath === "" || (
        relativePath !== ".." &&
        !relativePath.startsWith(`..${path.sep}`) &&
        !path.isAbsolute(relativePath)
    );
}

function isExcluded(filename, patterns = []) {
    return patterns.some((pattern) => matchesPath(filename, pattern));
}

function isIncluded(filename, isDirectory, patterns = []) {
    if (!patterns.length) return true;
    return patterns.some((pattern) => {
        if (matchesPath(filename, pattern)) return true;
        return isDirectory && matchesPath(pattern, filename);
    });
}

function resolvePatterns(entryRoot, patterns = []) {
    return patterns.map((pattern) => path.resolve(entryRoot, pattern));
}

function isPathWithin(filename, root) {
    const relativePath = path.relative(root, filename);
    return relativePath === "" || (
        relativePath !== ".." &&
        !relativePath.startsWith(`..${path.sep}`) &&
        !path.isAbsolute(relativePath)
    );
}

async function copyRecursive(source, entryRoot, outputRoot, rule, options, stats) {
    const entries = await fsp.readdir(source, { withFileTypes: true });
    for (const entry of entries) {
        const sourcePath = path.join(source, entry.name);
        const relativePath = normalizePath(path.relative(entryRoot, sourcePath));
        const isDirectory = entry.isDirectory();

        if (isExcluded(sourcePath, rule.excludePaths)) {
            stats.skipped++;
            if (options.verbose) console.log(`Excluded: ${relativePath}`);
            continue;
        }
        if (!isIncluded(sourcePath, isDirectory, rule.includePaths)) {
            stats.skipped++;
            if (options.verbose) console.log(`Skipped: ${relativePath}`);
            continue;
        }
        if (entry.isSymbolicLink()) {
            stats.skipped++;
            if (options.verbose) console.log(`Skipped symlink: ${relativePath}`);
            continue;
        }

        const outputPath = path.join(outputRoot, relativePath);
        if (isDirectory) {
            await copyRecursive(sourcePath, entryRoot, outputRoot, rule, options, stats);
            continue;
        }
        if (!entry.isFile()) {
            stats.skipped++;
            continue;
        }

        stats.copied++;
        stats.files.push({ sourcePath, outputPath });
        console.log(`${options.dryRun ? "Would copy" : "Copied"}: ${relativePath}`);
        if (!options.dryRun) {
            await fsp.mkdir(path.dirname(outputPath), { recursive: true });
            await fsp.copyFile(sourcePath, outputPath);
        }
    }
}

const UUID_FIELD_PATTERN = /(?:["']?uuid["']?)\s*:\s*(["'])([0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\1/gi;
const UUID_VALUE_PATTERN = /\b(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/gi;

async function readTextFile(filename) {
    const buffer = await fsp.readFile(filename);
    if (buffer.includes(0)) return null;
    return buffer.toString("utf8");
}

async function regenerateUUIDs(files, options) {
    const sourceUUIDs = new Set();
    for (const { sourcePath } of files) {
        const content = await readTextFile(sourcePath).catch(() => null);
        if (content === null) continue;
        for (const match of content.matchAll(UUID_FIELD_PATTERN)) {
            sourceUUIDs.add(match[2].toLowerCase());
        }
    }
    if (!sourceUUIDs.size) return { uuids: 0, files: 0 };

    const { uuid } = await import("@cocreate/utils");
    const replacements = new Map();
    const generated = new Set();
    for (const sourceUUID of sourceUUIDs) {
        let replacement;
        do {
            replacement = uuid();
        } while (generated.has(replacement) || sourceUUIDs.has(replacement));
        generated.add(replacement);
        replacements.set(sourceUUID, replacement);
    }

    let changedFiles = 0;
    const outputSources = new Map(files.map(({ sourcePath, outputPath }) => [outputPath, sourcePath]));
    for (const [outputPath, sourcePath] of outputSources) {
        const content = await readTextFile(options.dryRun ? sourcePath : outputPath).catch(() => null);
        if (content === null) continue;
        const updated = content.replace(UUID_VALUE_PATTERN, (value) => {
            const replacement = replacements.get(value.toLowerCase());
            if (!replacement) return value;
            return value.includes("-")
                ? `${replacement.slice(0, 8)}-${replacement.slice(8, 12)}-${replacement.slice(12, 16)}-${replacement.slice(16, 20)}-${replacement.slice(20)}`
                : replacement;
        });
        if (updated === content) continue;
        changedFiles++;
        console.log(`${options.dryRun ? "Would regenerate UUIDs in" : "Regenerated UUIDs in"}: ${outputPath}`);
        if (!options.dryRun) await fsp.writeFile(outputPath, updated);
    }
    return { uuids: replacements.size, files: changedFiles };
}

async function prepareRule(rule, index, configDirectory) {
    if (!rule || typeof rule !== "object") {
        throw new Error(`Template rule ${index + 1} must be an object`);
    }
    if (typeof rule.entry !== "string" || !rule.entry.trim()) {
        throw new Error(`Template rule ${index + 1} requires an entry path`);
    }
    if (typeof rule.output !== "string" || !rule.output.trim()) {
        throw new Error(`Template rule ${index + 1} requires an output path`);
    }
    for (const property of ["include", "exclude"]) {
        if (rule[property] !== undefined && !Array.isArray(rule[property])) {
            throw new Error(`Template rule ${index + 1} ${property} must be an array`);
        }
        if (rule[property]?.some((pattern) =>
            typeof pattern !== "string" || !pattern.trim()
        )) {
            throw new Error(
                `Template rule ${index + 1} ${property} paths must be non-empty strings`
            );
        }
    }
    if (rule.regenerateUUIDs !== undefined && typeof rule.regenerateUUIDs !== "boolean") {
        throw new Error(`Template rule ${index + 1} regenerateUUIDs must be a boolean`);
    }

    const entryRoot = path.resolve(configDirectory, rule.entry);
    const outputRoot = path.resolve(configDirectory, rule.output);
    const entryStats = await fsp.stat(entryRoot).catch(() => null);
    if (!entryStats?.isDirectory()) {
        throw new Error(`Template entry directory does not exist: ${entryRoot}`);
    }
    if (matchesPath(outputRoot, entryRoot)) {
        throw new Error(`Template output cannot be inside its entry directory: ${outputRoot}`);
    }

    const resolvedRule = {
        includePaths: resolvePatterns(entryRoot, rule.include),
        excludePaths: resolvePatterns(entryRoot, rule.exclude),
        regenerateUUIDs: rule.regenerateUUIDs === true
    };
    return { entryRoot, outputRoot, resolvedRule };
}

async function processPreparedRule(preparedRule, options) {
    const stats = { copied: 0, skipped: 0, files: [] };
    await copyRecursive(
        preparedRule.entryRoot,
        preparedRule.entryRoot,
        preparedRule.outputRoot,
        preparedRule.resolvedRule,
        options,
        stats
    );
    return stats;
}

async function processRule(rule, index, configDirectory, options) {
    const preparedRule = await prepareRule(rule, index, configDirectory);
    return processPreparedRule(preparedRule, options);
}

async function cleanOutputDirectories(preparedRules, configDirectory, options) {
    const outputRoots = [...new Set(preparedRules.map(({ outputRoot }) => outputRoot))];
    const entryRoots = preparedRules.map(({ entryRoot }) => entryRoot);
    const configRoot = path.resolve(configDirectory);

    for (const outputRoot of outputRoots) {
        if (outputRoot === path.parse(outputRoot).root) {
            throw new Error(`Template output cannot be a filesystem root: ${outputRoot}`);
        }
        if (isPathWithin(configRoot, outputRoot)) {
            throw new Error(`Template output cannot contain the CoCreate.config.js directory: ${outputRoot}`);
        }
        if (entryRoots.some((entryRoot) =>
            isPathWithin(outputRoot, entryRoot) || isPathWithin(entryRoot, outputRoot)
        )) {
            throw new Error(`Template output cannot overlap a template entry directory: ${outputRoot}`);
        }
    }

    for (const outputRoot of outputRoots) {
        console.log(`${options.dryRun ? "Would clean" : "Cleaned"} template output: ${outputRoot}`);
        if (!options.dryRun) {
            await fsp.rm(outputRoot, { recursive: true, force: true });
        }
    }
}

module.exports = async function template(_repositories, args = []) {
    const options = {
        clean: args.includes("--clean"),
        dryRun: args.includes("--dry-run") || args.includes("-n"),
        verbose: args.includes("--verbose") || args.includes("-v")
    };
    const unsupported = args.filter((arg) =>
        !["--clean", "--dry-run", "-n", "--verbose", "-v"].includes(arg)
    );
    if (unsupported.length) {
        throw new Error(`Unknown template option: ${unsupported[0]}`);
    }

    const config = await getConfig(process.cwd());
    if (!config?.configPath) {
        throw new Error("CoCreate.config.js could not be found");
    }
    const templateConfig = config.template;
    if (templateConfig === undefined) return [];

    let rules;
    if (Array.isArray(templateConfig)) {
        // Preserve support for existing CoCreate.config.js files.
        rules = templateConfig;
    } else if (templateConfig && typeof templateConfig === "object") {
        if (typeof templateConfig.entry !== "string" || !templateConfig.entry.trim()) {
            throw new Error("Template configuration requires an entry path");
        }
        if (typeof templateConfig.output !== "string" || !templateConfig.output.trim()) {
            throw new Error("Template configuration requires an output path");
        }
        if (templateConfig.generateUUIDs !== undefined && typeof templateConfig.generateUUIDs !== "boolean") {
            throw new Error("Template generateUUIDs must be a boolean");
        }
        const files = templateConfig.files === undefined
            ? [{}]
            : Array.isArray(templateConfig.files)
                ? templateConfig.files
                : [templateConfig.files];
        if (files.some((fileRule) => !fileRule || typeof fileRule !== "object" || Array.isArray(fileRule))) {
            throw new Error("Each template files entry must be an object");
        }
        rules = files.map((fileRule) => ({
            ...fileRule,
            entry: templateConfig.entry,
            output: templateConfig.output,
            regenerateUUIDs: templateConfig.generateUUIDs === true
        }));
    } else {
        throw new Error("CoCreate.config.js template must be an object or array");
    }
    if (!rules.length) return [];

    const configDirectory = path.dirname(config.configPath);
    const preparedRules = [];
    for (let index = 0; index < rules.length; index++) {
        preparedRules.push(await prepareRule(rules[index], index, configDirectory));
    }
    if (options.clean) {
        await cleanOutputDirectories(preparedRules, configDirectory, options);
    }

    const totals = { copied: 0, skipped: 0 };
    const copiedFiles = [];
    for (const preparedRule of preparedRules) {
        const stats = await processPreparedRule(preparedRule, options);
        totals.copied += stats.copied;
        totals.skipped += stats.skipped;
        copiedFiles.push(...stats.files);
    }
    const regenerateRules = preparedRules.filter(({ resolvedRule }) => resolvedRule.regenerateUUIDs);
    if (regenerateRules.length) {
        const regenerateOutputRoots = new Set(regenerateRules.map(({ outputRoot }) => outputRoot));
        const uuidFiles = copiedFiles.filter(({ outputPath }) =>
            [...regenerateOutputRoots].some((outputRoot) => isPathWithin(outputPath, outputRoot))
        );
        const regenerated = await regenerateUUIDs(uuidFiles, options);
        console.log(
            `Template UUIDs: ${regenerated.uuids} value(s) selected, ` +
            `${regenerated.files} file(s) ${options.dryRun ? "would be updated" : "updated"}`
        );
    }
    console.log(
        `Template complete: ${totals.copied} file(s) ${options.dryRun ? "selected" : "copied"}, ` +
        `${totals.skipped} item(s) skipped`
    );
    return [];
};

module.exports.normalizePath = normalizePath;
module.exports.isExcluded = isExcluded;
module.exports.isIncluded = isIncluded;
module.exports.resolvePatterns = resolvePatterns;
module.exports.processRule = processRule;

module.exports.help = function () {
    return {
        description: "Copy files from configured template entry directories to their output directories.",
        usage: "coc template [--clean] [--dry-run | -n] [--verbose | -v]",
        arguments: [],
        options: [
            { name: "--clean", description: "Remove configured output directories before copying, subject to path safety checks." },
            { name: "--dry-run, -n", description: "Preview selected files and requested cleanup without modifying the filesystem." },
            { name: "--verbose, -v", description: "Report excluded and skipped entries." }
        ],
        examples: ["coc template", "coc template --clean", "coc template --clean --dry-run --verbose"],
        notes: [
            "Reads the template object in CoCreate.config.js; entry and output are required, and files accepts one copy-selection object or an array of passes.",
            "Resolves entry and output relative to the configuration directory.",
            "Optional include and exclude arrays on each files entry select paths relative to entry; they are not glob patterns.",
            "Set generateUUIDs: true to generate a new Utils UUIDv7 for each UUID field and replace matching references across the combined copied output.",
            "Preserves relative file paths, skips symbolic links and replaces existing destination files.",
            "Without --clean, unrelated existing output files are retained.",
            "Cleanup rejects filesystem roots, outputs containing the configuration directory and outputs overlapping template entry directories.",
            "Unknown options and positional arguments are rejected."
        ]
    };
};
