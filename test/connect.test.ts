// Connect an Assistant (src/connect.ts, copied from EDGEfx's e7bebd5): which assistants are found, how each reaches REDsave now, and what connecting
// runs. A scratch home folder and stand-in commands: never the owner's real settings or the real claude and codex.
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { type Run, addLine, bareFolder, connect, findAssistants, pluginWith, stateOf, titled, withCommands } from '../src/connect';

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'redsave-connect-'));
const write = (file: string, body: unknown) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body)); };
/** Stand-in commands: the ones named answer, every line is noted. */
const commands = (answer: string[], fail: RegExp[] = []) => {
  const ran: { line: string; cwd?: string }[] = [];
  const run: Run = async (line, cwd) => {
    ran.push({ line, cwd });
    return { ok: answer.some((c) => line.startsWith(`${c} `)) && !fail.some((f) => f.test(line)), out: fail.some((f) => f.test(line)) ? 'refused\nmore' : 'ok' };
  };
  return { run, ran };
};
const NODE = { command: 'node', env: {} };
const FILE = 'C:\\Users\\x\\AppData\\Local\\REDsave\\server\\redsave-mcp.cjs';
// REDsave's server takes its settings as arguments after its file.
const ARGS = [FILE, '--saves', 'C:\\Users\\x\\Saved Games\\CD Projekt Red\\Cyberpunk 2077'];
const ARGLINE = ARGS.map((a) => `"${a}"`).join(' ');

test('nothing found on a clean PC; each assistant by its command or by its settings folder', async () => {
  const home = scratch();
  try {
    assert.deepEqual(await findAssistants(home, commands([]).run), []);
    fs.mkdirSync(path.join(home, '.codex'));
    const one = await findAssistants(home, commands([]).run);
    assert.deepEqual(one.map((a) => [a.id, a.cli]), [['codex', false]]);
    assert.match(stateOf(one[0]), /codex command is not on the PATH/);
    const both = await findAssistants(home, commands(['claude', 'codex']).run);
    assert.deepEqual(both.map((a) => [a.id, a.cli]), [['claude', true], ['codex', true]]);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('how each reaches REDsave: for every session, in this folder only, or through a plugin', async () => {
  const home = scratch();
  try {
    write(path.join(home, '.claude.json'), { mcpServers: { redsave: {} }, projects: { 'E:/Mods/Proj': { mcpServers: { redsave: {} } } } });
    write(path.join(home, '.codex', 'config.toml'), '[mcp_servers.pencil]\ncommand = "x"\n\n[mcp_servers.redsave]\ncommand = "node"\n');
    const [claude, codex] = await findAssistants(home, commands(['claude', 'codex']).run, 'e:\\mods\\proj\\');
    assert.deepEqual(claude.connected, { user: true, here: true, plugin: undefined });
    assert.equal(stateOf(claude), 'connected');
    assert.deepEqual(codex.connected, { user: true, here: false });

    // A plugin counts only when it is installed, enabled, and carries a server of this name.
    const dir = path.join(home, '.claude', 'plugins', 'cache', 'edgemodders', 'edge', '0.3.0');
    write(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), { version: 2, plugins: { 'edge@edgemodders': [{ scope: 'user', installPath: dir }] } });
    write(path.join(dir, '.claude-plugin', 'plugin.json'), { name: 'edge', mcpServers: { rednode: {}, redcode: {} } });
    write(path.join(home, '.claude', 'settings.json'), { enabledPlugins: { 'edge@edgemodders': true } });
    assert.equal(pluginWith(home, 'redsave'), undefined, 'installed and enabled, but without redsave');
    write(path.join(dir, '.claude-plugin', 'plugin.json'), { name: 'edge', mcpServers: { rednode: {}, redsave: {} } });
    assert.equal(pluginWith(home, 'redsave'), 'plugin:edge:redsave');
    write(path.join(home, '.claude', 'settings.json'), { enabledPlugins: { 'edge@edgemodders': false } });
    assert.equal(pluginWith(home, 'redsave'), undefined, 'not enabled');
    write(path.join(home, '.claude', 'settings.json'), { enabledPlugins: { 'edge@edgemodders': true } });
    write(path.join(dir, '.claude-plugin', 'plugin.json'), { name: 'edge', mcpServers: './.mcp.json' });
    write(path.join(dir, '.mcp.json'), { mcpServers: { redsave: {} } });
    assert.equal(pluginWith(home, 'redsave'), 'plugin:edge:redsave', 'servers in a file the manifest names');
    const [withPlugin] = await findAssistants(home, commands(['claude']).run);
    assert.match(stateOf(withPlugin), /connected twice: by the EDGE plugin \(plugin:edge:redsave\) and by an entry of its own/, 'its own entry is in .claude.json too');
    write(path.join(home, '.claude.json'), {});
    const [pluginOnly] = await findAssistants(home, commands(['claude']).run);
    assert.equal(stateOf(pluginOnly), 'connected by the EDGE plugin (plugin:edge:redsave)');
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test("connecting runs each assistant's own command, after taking the earlier registrations away", async () => {
  assert.equal(addLine('claude', { command: 'C:\\Code\\Code.exe', env: { ELECTRON_RUN_AS_NODE: '1' } }, ARGS), `claude mcp add --scope user redsave -e ELECTRON_RUN_AS_NODE=1 -- "C:\\Code\\Code.exe" ${ARGLINE}`);
  assert.equal(addLine('codex', NODE, ARGS), `codex mcp add redsave -- "node" ${ARGLINE}`);
  // A folder typed with a trailing backslash would end its argument in \", escaping the quote.
  assert.equal(addLine('codex', NODE, [FILE, '--library', 'E:\\Loadouts\\', '--saves', 'D:\\']), `codex mcp add redsave -- "node" "${FILE}" "--library" "E:\\Loadouts" "--saves" "D:/"`);
  assert.equal(bareFolder('E:/Loadouts//'), 'E:/Loadouts');

  const claude = { id: 'claude' as const, name: 'Claude Code', cli: true, connected: { user: true, here: true } };
  const c = commands(['claude']);
  const done = await connect(claude, c.run, NODE, ARGS, 'E:\\Mods\\Proj');
  assert.ok(done.ok);
  assert.deepEqual(c.ran, [
    { line: 'claude mcp remove --scope user redsave', cwd: undefined },
    { line: 'claude mcp remove --scope local redsave', cwd: 'E:\\Mods\\Proj' },
    { line: `claude mcp add --scope user redsave -- "node" ${ARGLINE}`, cwd: undefined },
  ]);
  assert.deepEqual(done.removed, ['for every session', 'in this folder']);

  const codex = { id: 'codex' as const, name: 'Codex', cli: true, connected: { user: false, here: false } };
  const x = commands(['codex']);
  assert.ok((await connect(codex, x.run, NODE, ARGS)).ok);
  assert.deepEqual(x.ran.map((r) => r.line), [`codex mcp add redsave -- "node" ${ARGLINE}`], 'nothing to remove first');
});

test('claude and codex are found where their installers put them when the PATH does not have them', async () => {
  const home = scratch();
  try {
    const c = commands([]); // nothing on the PATH answers
    assert.equal(await withCommands(home, c.run), c.run, 'neither anywhere: the lines stay as they are');
    const claude = path.join(home, '.local', 'bin', 'claude.exe');
    const codex = path.join(home, 'AppData', 'Roaming', 'npm', 'codex.cmd');
    write(claude, '');
    write(codex, '');
    const ran: string[] = [];
    const run = await withCommands(home, async (line) => { ran.push(line); return { ok: line.startsWith('"'), out: '' }; });
    assert.ok((await run('claude --version')).ok);
    await run('codex mcp add redsave -- "node" "x"');
    await run('node --version');
    assert.deepEqual(ran.slice(-3), [`"${claude}" --version`, `"${codex}" mcp add redsave -- "node" "x"`, 'node --version'], 'only a line that begins with one of them is changed');
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('the apps are found by their settings folder, and connected by an entry written into their own file', async () => {
  const home = scratch();
  try {
    fs.mkdirSync(path.join(home, 'AppData', 'Roaming', 'Claude'), { recursive: true });
    write(path.join(home, 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json'), { mcpServers: {}, preferences: { x: 1 } });
    write(path.join(home, '.gemini', 'settings.json'), { mcpServers: { pencil: { command: 'p', args: [], env: {} } }, theme: 'dark' });
    fs.mkdirSync(path.join(home, '.cursor'));
    write(path.join(home, '.codeium', 'windsurf', 'mcp_config.json'), { mcpServers: { redsave: { command: 'old', args: ['old.cjs'] } } });
    write(path.join(home, '.config', 'opencode', 'opencode.json'), { $schema: 'https://opencode.ai/config.json', mcp: { pencil: { type: 'local', command: ['p'], enabled: true } } });
    const found = await findAssistants(home, commands([]).run);
    assert.deepEqual(found.map((a) => [a.id, stateOf(a)]), [['desktop', ''], ['gemini', ''], ['cursor', ''], ['windsurf', 'connected'], ['opencode', '']]);

    const by = (id: string) => found.find((a) => a.id === id)!;
    const c = commands([]);
    const desktop = await connect(by('desktop'), c.run, NODE, ARGS, undefined, '20261226120000');
    assert.ok(desktop.ok && /Quit Claude Desktop/.test(desktop.said) && /claude_desktop_config\.json\.20261226120000\.redsave-backup/.test(desktop.said));
    const desktopFile = path.join(home, 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json');
    assert.deepEqual(JSON.parse(fs.readFileSync(desktopFile, 'utf8')), { mcpServers: { redsave: { command: 'node', args: ARGS } }, preferences: { x: 1 } });
    assert.deepEqual(JSON.parse(fs.readFileSync(`${desktopFile}.20261226120000.redsave-backup`, 'utf8')), { mcpServers: {}, preferences: { x: 1 } }, 'the file as it was, kept');

    await connect(by('gemini'), c.run, { command: 'C:\\Code\\Code.exe', env: { ELECTRON_RUN_AS_NODE: '1' } }, ARGS, undefined, 's');
    const gemini = JSON.parse(fs.readFileSync(path.join(home, '.gemini', 'settings.json'), 'utf8'));
    assert.deepEqual(gemini.mcpServers.redsave, { command: 'C:\\Code\\Code.exe', args: ARGS, env: { ELECTRON_RUN_AS_NODE: '1' } });
    assert.ok(gemini.mcpServers.pencil && gemini.theme === 'dark', 'every other entry stays');

    const cursor = await connect(by('cursor'), c.run, NODE, ARGS, undefined, 's');
    assert.ok(cursor.ok && !/kept beside it/.test(cursor.said), 'a new file: nothing to keep');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8')), { mcpServers: { redsave: { command: 'node', args: ARGS } } });

    const windsurf = await connect(by('windsurf'), c.run, NODE, ARGS, undefined, 's');
    assert.deepEqual(windsurf.removed, ['its earlier entry, replaced']);

    await connect(by('opencode'), c.run, NODE, ARGS, undefined, 's');
    const open = JSON.parse(fs.readFileSync(path.join(home, '.config', 'opencode', 'opencode.json'), 'utf8'));
    assert.deepEqual(open.mcp.redsave, { type: 'local', command: ['node', ...ARGS], enabled: true }, "OpenCode's own shape: the command as a list");
    assert.ok(open.mcp.pencil && open.$schema);
    // REDsave's folders in an app's entry, bare too: OpenCode's command list and the others' args.
    await connect(by('cursor'), c.run, NODE, [FILE, '--library', 'E:\\Loadouts\\'], undefined, 't');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8')).mcpServers.redsave.args, [FILE, '--library', 'E:\\Loadouts']);
    await connect(by('opencode'), c.run, NODE, [FILE, '--library', 'E:\\'], undefined, 't');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, '.config', 'opencode', 'opencode.json'), 'utf8')).mcp.redsave.command, ['node', FILE, '--library', 'E:/']);
    assert.deepEqual(c.ran, [], 'no command was run for any app');
    assert.equal(stateOf((await findAssistants(home, commands([]).run)).find((a) => a.id === 'opencode')!), 'connected');
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('a settings file that is not plain JSON is left as it is, with the entry to copy', async () => {
  const home = scratch();
  try {
    const file = path.join(home, '.config', 'opencode', 'opencode.jsonc');
    write(file, '{\n  // mine\n  "mcp": {}\n}\n');
    const [open] = await findAssistants(home, commands([]).run);
    assert.equal(open.config, file, 'opencode.jsonc when there is no opencode.json');
    const r = await connect(open, commands([]).run, NODE, ARGS, undefined, 's');
    assert.ok(!r.ok && /not plain JSON/.test(r.said) && /"mcp"/.test(r.copy ?? ''));
    assert.equal(fs.readFileSync(file, 'utf8'), '{\n  // mine\n  "mcp": {}\n}\n');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['opencode.jsonc'], 'no backup, no temporary file');
    const percent = await connect(open, commands([]).run, NODE, ['%LOCALAPPDATA%\\x.cjs'], undefined, 's');
    assert.ok(!percent.ok && /unexpanded variable/.test(percent.said));
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('a settings file that cannot be written is left as it was, said in words, with no backup or temporary file left', async () => {
  const home = scratch();
  const file = path.join(home, '.cursor', 'mcp.json');
  // Windows refuses a rename over a read-only file; Linux, where GitHub runs this, only in a read-only folder
  // (EDGEfactory's 22d5cb0).
  const windows = process.platform === 'win32';
  const lock = (on: boolean) => (windows ? fs.chmodSync(file, on ? 0o444 : 0o644) : fs.chmodSync(path.dirname(file), on ? 0o555 : 0o755));
  try {
    write(file, { mcpServers: { pencil: {} } });
    lock(true);
    const [cursor] = await findAssistants(home, commands([]).run);
    const r = await connect(cursor, commands([]).run, NODE, ARGS, undefined, 's');
    assert.ok(!r.ok && /was not changed/.test(r.said) && /"mcpServers"/.test(r.copy ?? ''), r.said);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { mcpServers: { pencil: {} } });
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['mcp.json']);
    lock(false);

    // A folder in the file's place: refused in words too.
    const gemini = path.join(home, '.gemini', 'settings.json');
    fs.mkdirSync(gemini, { recursive: true });
    const g = (await findAssistants(home, commands([]).run)).find((a) => a.id === 'gemini')!;
    const r2 = await connect(g, commands([]).run, NODE, ARGS, undefined, 's');
    assert.ok(!r2.ok && /was not changed/.test(r2.said), r2.said);
  } finally { try { lock(false); } catch { /* gone */ } fs.rmSync(home, { recursive: true, force: true }); }
});

test("the tool's name in front of a message, once", () => {
  assert.equal(titled('REDsave is connected to Claude Code twice.'), 'REDsave is connected to Claude Code twice.');
  assert.equal(titled("Codex didn't take the server."), "REDsave: Codex didn't take the server.");
});

test('connecting refuses, and says why: a plugin has it, a %VARIABLE% path, no command, or the add failed after a remove', async () => {
  const c = commands(['claude']);
  const plugin = await connect({ id: 'claude', name: 'Claude Code', cli: true, connected: { user: false, here: false, plugin: 'plugin:edge:redsave' } }, c.run, NODE, ARGS);
  assert.ok(!plugin.ok && /already connects REDsave to Claude Code \(plugin:edge:redsave\)/.test(plugin.said) && /run every tool twice/.test(plugin.said));
  // Connected twice, by the plugin and by an entry of its own: said, and the remove line only offered to copy.
  const twice = { id: 'claude' as const, name: 'Claude Code', cli: true, connected: { user: true, here: false, plugin: 'plugin:edge:redsave' } };
  assert.match(stateOf(twice), /^connected twice: by the EDGE plugin \(plugin:edge:redsave\) and by an entry of its own$/);
  const both = await connect(twice, c.run, NODE, ARGS);
  assert.ok(!both.ok && /runs twice/.test(both.said) && /Nothing was changed/.test(both.said));
  assert.equal(both.copy, 'claude mcp remove --scope user redsave');
  const hereToo = { ...twice, connected: { user: false, here: true, plugin: 'plugin:edge:redsave' } };
  assert.match(stateOf(hereToo), /and by an entry of its own in this folder$/);
  const local = await connect(hereToo, c.run, NODE, ARGS, 'E:\\Mods\\Proj');
  assert.equal(local.copy, 'claude mcp remove --scope local redsave');
  assert.match(local.said, /\(the local one in this folder\)/);
  const bothScopes = await connect({ ...twice, connected: { user: true, here: true, plugin: 'plugin:edge:redsave' } }, c.run, NODE, ARGS, 'E:\\Mods\\Proj');
  assert.equal(bothScopes.copy, 'claude mcp remove --scope user redsave\nclaude mcp remove --scope local redsave', 'two lines, no &&: PowerShell 5.1 refuses it');
  const percent = await connect({ id: 'codex', name: 'Codex', cli: true, connected: { user: false, here: false } }, c.run, NODE, ['%LOCALAPPDATA%\\REDsave\\server\\redsave-mcp.cjs']);
  assert.ok(!percent.ok && /unexpanded variable/.test(percent.said));
  const inArg = await connect({ id: 'codex', name: 'Codex', cli: true, connected: { user: false, here: false } }, c.run, NODE, [FILE, '--saves', '%USERPROFILE%\\Saved Games']);
  assert.ok(!inArg.ok && /unexpanded variable in it \(%USERPROFILE%/.test(inArg.said), "REDsave's arguments are checked too");
  const none = await connect({ id: 'claude', name: 'Claude Code', cli: false, connected: { user: false, here: false } }, c.run, NODE, ARGS);
  assert.ok(!none.ok && /isn't on the PATH \(Claude Code's VS Code extension keeps its own\)/.test(none.said));
  assert.deepEqual(c.ran, [], 'nothing was run for any of these');

  const f = commands(['codex'], [/^codex mcp add/]);
  const failed = await connect({ id: 'codex', name: 'Codex', cli: true, connected: { user: true, here: false } }, f.run, NODE, ARGS);
  assert.ok(!failed.ok);
  assert.match(failed.said, /Codex didn't take the server: refused\. REDsave's earlier registration \(for every session\) was removed before, so Codex has none now/);
});
