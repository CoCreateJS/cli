const fs = require('node:fs/promises');
const path = require('node:path');

const usage = `Usage: coc db [JSON | request.json]
With no argument, reads the same JSON envelope as coc send from stdin.
Calls CRUD with CoCreateDB's local directory and persistence config, without Socket authorization.`;

async function readStdin() {
    let input = '';
    for await (const chunk of process.stdin) input += chunk;
    return input;
}

function stringifyResponse(response) {
    const secrets = new Set(['key', 'apikey', 'api_key', 'password', 'token', 'authorization',
        'connectionstring', 'privatekey', 'clientsecret', 'secret', 'secretaccesskey']);
    return JSON.stringify(response, (key, value) => secrets.has(key.toLowerCase()) ? '[redacted]' : value, 2);
}

/**
 * Execute a local database envelope without a Socket connection.
 * @name db
 * @kind function
 * @environment server
 */
module.exports = async function db(repositories, args = [], projectConfig = {}) {
    if (args.includes('--help') || args.includes('-h')) {
        process.stdout.write(`${usage}\n`);
        return [];
    }
    try {
        let input = args.length ? args.join(' ') : await readStdin();
        if (!input.trim()) throw new Error('Provide a JSON envelope, a JSON file, or stdin.');
        try { input = await fs.readFile(path.resolve(input.trim()), 'utf8'); }
        catch (error) { if (!['ENOENT', 'ENAMETOOLONG', 'ENOTDIR', 'EINVAL'].includes(error.code)) throw error; }
        const payload = JSON.parse(input);
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('The envelope must be a JSON object.');
        if (!/^db\.(storage|database|array|index|object)\.(create|read|update|delete)$/.test(payload.execute)) {
            throw new Error('The envelope requires a supported CRUD execute operation, such as db.object.read.');
        }
        const [{ default: Config }, { default: DB }] = await Promise.all([
            import('@cocreate/config'), import('@cocreate/db')
        ]);
        const defaults = await Config.prompt(
            { organizationId: {}, host: {}, db: {} }, true, false, projectConfig.configPath
        );
        const platformOrganizationId = projectConfig.organizationId || defaults.organizationId || payload.organizationId;
        const organizationId = payload.organizationId ?? platformOrganizationId;
        if (typeof organizationId !== 'string' || !organizationId.trim()) throw new Error('An organizationId is required.');
        if (typeof platformOrganizationId !== 'string' || !platformOrganizationId.trim())
            throw new Error('A platform organizationId is required.');

        const host = typeof projectConfig.host === 'string' ? projectConfig.host : defaults.host;
        const dbConfig = projectConfig.db ?? defaults.db ?? {};
        const directory = process.env.COCREATE_DB_DIRECTORY ||
            dbConfig.path || dbConfig.basePath || dbConfig.directory;
        // Opening an existing local database must never clear disk-cache storage.
        const mode = dbConfig.mode === 'disk-cache' ? 'disk-first' : dbConfig.mode;
        const db = await DB.init({ organizationId: platformOrganizationId, host }, {
            config: dbConfig, basePath: directory, mode
        });
        let response;
        try {
            response = await db.execute({ ...payload, organizationId });
        } finally {
            await db.trees.close();
            await db.persistence?.close();
        }
        process.stdout.write(`${stringifyResponse(response)}\n`);
        if (!response || response.success === false ||
            (Array.isArray(response.error) ? response.error.length : response.error)) process.exitCode = 1;
        return [];
    } catch (error) {
        // JSON parser errors can contain fragments of a credential-bearing input.
        const message = error instanceof SyntaxError ? 'The envelope must contain valid JSON.' : error.message;
        console.error(`DB failed: ${message}`);
        process.exitCode = 1;
        return [];
    }
};

module.exports.help = function () {
    return {
        description: "Execute local CoCreateDB CRUD operations without a Socket connection.",
        usage: "coc db [JSON | request.json]",
        arguments: [
            { name: "JSON | request.json", description: "JSON request envelope or path to a JSON request file. Reads stdin when omitted." }
        ],
        options: [
            { name: "--help, -h", description: "Display command help." }
        ],
        examples: ["coc db request.json", "cat request.json | coc db"],
        notes: [
            "Supports create, read, update and delete on storage, database, array, index and object.",
            "Requires an organizationId from the request or configuration and a platform organizationId.",
            "Uses local database and persistence configuration without Socket authorization.",
            "COCREATE_DB_DIRECTORY overrides the configured database directory.",
            "Response JSON redacts recognized credential fields."
        ]
    };
};
