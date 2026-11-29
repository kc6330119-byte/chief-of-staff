// The team playbook kit (0.5.0 step 2): what an export writes, worked out here and written by the app
// (app/src/export.rs). Nothing is written from this file. A kit is made only from a playbook the export check found
// nothing in (playbook::kit), and it holds:
//
//   .claude-plugin/plugin.json        name "team-playbook", the version, a description
//   .claude-plugin/marketplace.json   lets Claude Code install the plugin from the kit's own folder
//   README.md                         written here: what is inside, and the two ways to install it
//   CHANGELOG.md  rules.md  skills/  agents/  hooks/<name>.sh     from playbook/, byte for byte
//   hooks/hooks.json                  the guardrails for the plugin route: PreToolUse, each script on its "# Tool:"
//   settings-hooks.json               the same guardrails in the form .claude/settings.json takes, for the copy route
//
// Every file from playbook/ is the bytes the check read: nothing is read again, and nothing from outside playbook/ is
// in a kit.
use serde_json::json;

use crate::playbook::{Guardrail, Read};
/// JSON as the app writes it elsewhere: two spaces, and a newline at the end.
fn to_json_text(data: &serde_json::Value) -> String {
    serde_json::to_string_pretty(data).unwrap() + "\n"
}

/// The plugin's name: skills and agents installed as a plugin are prefixed with it.
pub const PLUGIN: &str = "team-playbook";
/// The name the kit's folder is installed from, as `claude plugin install team-playbook@team-playbook-kit` writes it.
pub const MARKETPLACE: &str = "team-playbook-kit";

#[derive(Debug, Clone, PartialEq)]
pub struct KitFile {
    /// Where the file goes in the kit, with "/" between folders: "skills/handoff-note/SKILL.md".
    pub path: String,
    pub bytes: Vec<u8>,
    /// The file in the workspace these bytes were read from; None for a file written here.
    pub from: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Kit {
    pub version: String,
    /// The kit's folder: team-playbook-<version>.
    pub folder: String,
    pub files: Vec<KitFile>,
    /// How many standing rules rules.md has; None when the playbook has no rules.md.
    pub rules: Option<usize>,
    pub skills: Vec<String>,
    pub agents: Vec<String>,
    pub guardrails: Vec<String>,
}

fn counted(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

/// "a", "a and b", "a, b and c".
fn listed(items: &[String]) -> String {
    match items {
        [] => String::new(),
        [one] => one.clone(),
        [most @ .., last] => format!("{} and {last}", most.join(", ")),
    }
}

fn coded(names: &[String], prefix: &str) -> String {
    listed(&names.iter().map(|n| format!("`{prefix}{n}`")).collect::<Vec<_>>())
}

impl Kit {
    /// How many of each kind the kit holds: "4 standing rules, 2 skills, 1 agent and 2 guardrails".
    pub fn holds(&self) -> String {
        listed(&[
            self.rules.map_or("no standing rules".to_string(), |n| counted(n, "standing rule", "standing rules")),
            counted(self.skills.len(), "skill", "skills"),
            counted(self.agents.len(), "agent", "agents"),
            counted(self.guardrails.len(), "guardrail", "guardrails"),
        ])
    }
}

/// The guardrails as hooks: PreToolUse, each script on the tool its "# Tool:" line names. `folder` is where the scripts
/// are when the hooks run.
fn hooks(guardrails: &[Guardrail], folder: &str) -> serde_json::Value {
    let entries: Vec<_> = guardrails.iter().map(|g| json!({
        "matcher": g.tool,
        "hooks": [{ "type": "command", "command": format!("sh \"{folder}/{}\"", g.file) }],
    })).collect();
    json!({ "hooks": { "PreToolUse": entries } })
}

/// The kit for a playbook the export check found nothing in.
pub(crate) fn build(read: &Read) -> Kit {
    let version = read.version.clone().expect("a playbook that is ready has a version");
    let skills = read.skills.clone();
    let agents: Vec<String> = read.agents.iter().map(|f| f.strip_suffix(".md").unwrap_or(f).to_string()).collect();
    let guardrails: Vec<String> = read.guardrails.iter().map(|g| g.file.clone()).collect();
    let description = format!("The team playbook, version {version}: the skills, agents and guardrails a team shares.");
    let made = |path: &str, text: String| KitFile { path: path.to_string(), bytes: text.into_bytes(), from: None };

    let mut files = vec![
        made(".claude-plugin/plugin.json", to_json_text(&json!({ "name": PLUGIN, "version": version, "description": description }))),
        made(".claude-plugin/marketplace.json", to_json_text(&json!({
            "name": MARKETPLACE,
            "owner": { "name": "Team playbook" },
            "metadata": { "description": "A team playbook kit: install the team-playbook plugin from this folder." },
            "plugins": [{ "name": PLUGIN, "source": "./", "description": description, "version": version }],
        }))),
        made("README.md", readme(read, &version, &skills, &agents)),
    ];
    for c in &read.carried {
        files.push(KitFile { path: c.kit.clone(), bytes: c.text.clone().into_bytes(), from: Some(c.rel.clone()) });
    }
    if !read.guardrails.is_empty() {
        files.push(made("hooks/hooks.json", to_json_text(&hooks(&read.guardrails, "${CLAUDE_PLUGIN_ROOT}/hooks"))));
        files.push(made("settings-hooks.json", to_json_text(&hooks(&read.guardrails, "$CLAUDE_PROJECT_DIR/.claude/hooks"))));
    }
    Kit { folder: format!("{PLUGIN}-{version}"), version, files, rules: read.rule_count, skills, agents, guardrails }
}

/// The kit's README: the version, what is inside, both install routes step by step, the standing rules, and the
/// guardrails. It is written from the playbook's own files, which the export check has been through.
fn readme(read: &Read, version: &str, skills: &[String], agents: &[String]) -> String {
    let has_rules = read.rule_count.is_some();
    let has_hooks = !read.guardrails.is_empty();
    let mut lines: Vec<String> = Vec::new();
    let mut say = |line: &str| lines.push(line.to_string());

    say(&format!("# Team playbook {version}"));
    say("");
    say(&format!("Version {version}{}.", read.date.as_deref().map(|d| format!(", dated {d}")).unwrap_or_default()));
    say("");
    say("This folder is a team playbook kit: the standing rules, skills, agents and guardrails a team wants every Claude");
    say(&format!("Code assistant to follow. {} exported it from the `playbook/` folder of a workspace.", *crate::APP_NAME));
    say("");
    say("## What is inside");
    say("");
    if let Some(n) = read.rule_count { say(&format!("- `rules.md`: the standing rules, {n} of them.")); }
    if !skills.is_empty() { say(&format!("- `skills/`: {}: {}.", counted(skills.len(), "skill", "skills"), coded(skills, ""))); }
    if !agents.is_empty() { say(&format!("- `agents/`: {}: {}.", counted(agents.len(), "agent", "agents"), coded(agents, ""))); }
    if has_hooks {
        let scripts: Vec<String> = read.guardrails.iter().map(|g| g.file.clone()).collect();
        say(&format!("- `hooks/`: {}, each a script that blocks something: {}.", counted(scripts.len(), "guardrail", "guardrails"), coded(&scripts, "")));
        say("  `hooks/hooks.json` connects them to Claude Code when the kit is installed as a plugin.");
        say("- `settings-hooks.json`: the same guardrails in the form a project's `.claude/settings.json` takes, for the copy");
        say("  route.");
    }
    say("- `CHANGELOG.md`: what changed in each version.");
    say("- `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`: they make this folder a Claude Code plugin");
    say(&format!("  named `{PLUGIN}`."));
    say("- `README.md`: this file.");
    say("");
    say("There are two ways to put the playbook into a project. Use one, not both: with both, each skill and agent is");
    say("listed twice and each guardrail runs twice.");
    if has_hooks {
        say("");
        say("Read the scripts in `hooks/` before you install. Claude Code runs a guardrail by itself, without asking each time.");
    }

    say("");
    say("## Route 1: install it as a plugin");
    say("");
    say("1. Put this folder where it will stay. Claude Code remembers its path.");
    say("2. In Terminal, go to your project's folder.");
    say("3. Tell Claude Code where this folder is. Write this folder's full path in place of `<this folder>`:");
    say("");
    say("   ```");
    say("   claude plugin marketplace add \"<this folder>\" --scope project");
    say("   ```");
    say("");
    say("4. Install the plugin:");
    say("");
    say("   ```");
    say(&format!("   claude plugin install {PLUGIN}@{MARKETPLACE} --scope project"));
    say("   ```");
    say("");
    let mut step = 5;
    if has_rules {
        say(&format!("{step}. Add the standing rules: follow \"The standing rules\" below. A plugin does not carry them."));
        step += 1;
    }
    say(&format!("{step}. Start a new Claude Code session in the project."));
    if !skills.is_empty() || !agents.is_empty() {
        let prefix = format!("{PLUGIN}:");
        let mut named = format!("Installed as a plugin, each skill and agent is prefixed `{prefix}`.");
        if !skills.is_empty() { named.push_str(&format!(" The {} {}.", if skills.len() == 1 { "skill is" } else { "skills are" }, coded(skills, &prefix))); }
        if !agents.is_empty() { named.push_str(&format!(" The {} {}.", if agents.len() == 1 { "agent is" } else { "agents are" }, coded(agents, &prefix))); }
        say("");
        say(&named);
    }
    say("");
    say("What the install writes:");
    say("");
    say("- In the project: `.claude/settings.json` gains `extraKnownMarketplaces`, which holds this folder's path on your");
    say("  computer, and `enabledPlugins`.");
    say("- Outside the project, in your own Claude Code settings, even with `--scope project`: a record in");
    say("  `~/.claude/plugins/installed_plugins.json`, a record in `~/.claude/plugins/known_marketplaces.json`, and a copy of");
    say(&format!("  the plugin under `~/.claude/plugins/cache/{MARKETPLACE}/`."));
    say("");
    say("The install writes this folder's path on your computer into the project's `.claude/settings.json`, and that path");
    say("means nothing on anyone else's computer. So for a project that is shared in a repository, use Route 2. Or keep");
    say("this kit in a git repository of its own and, in step 3, give that repository's address in place of this folder's");
    say("path.");
    say("");
    say("To remove the plugin, in the project's folder:");
    say("");
    say("```");
    say(&format!("claude plugin uninstall {PLUGIN}@{MARKETPLACE} --scope project"));
    say(&format!("claude plugin marketplace remove {MARKETPLACE}"));
    say("```");
    say("");
    say(&format!("The copy under `~/.claude/plugins/cache/{MARKETPLACE}/` stays until you delete that folder."));

    say("");
    say("## Route 2: copy the files");
    say("");
    say("Nothing is installed: the files become part of the project. `.claude` is a hidden folder: in Finder, press");
    say("Command-Shift-period to see it. Make any folder that is missing.");
    say("");
    let mut steps: Vec<Vec<&str>> = Vec::new();
    if !skills.is_empty() { steps.push(vec!["Copy each folder in `skills/` into the project's `.claude/skills/`."]); }
    if !agents.is_empty() { steps.push(vec!["Copy each file in `agents/` into the project's `.claude/agents/`."]); }
    if has_hooks {
        steps.push(vec!["Copy each `.sh` file in `hooks/` into the project's `.claude/hooks/`. Leave `hooks.json` where it is: it is for",
            "the plugin route."]);
        steps.push(vec!["Connect the guardrails. If the project has no `.claude/settings.json`, copy `settings-hooks.json` there under",
            "that name. If it has one, add each entry under `\"PreToolUse\"` in `settings-hooks.json` to the `\"hooks\"` in yours."]);
    }
    if has_rules { steps.push(vec!["Add the standing rules: follow \"The standing rules\" below."]); }
    steps.push(vec!["Start a new Claude Code session in the project."]);
    for (i, step) in steps.iter().enumerate() {
        say(&format!("{}. {}", i + 1, step[0]));
        for more in &step[1..] { say(&format!("   {more}")); }
    }
    if !skills.is_empty() {
        say("");
        say(&format!("Copied this way, a skill keeps its plain name: {}.", coded(skills, "/")));
    }

    if has_rules {
        say("");
        say("## The standing rules");
        say("");
        say("Neither route makes Claude Code read `rules.md`. For that:");
        say("");
        say("1. Copy `rules.md` into the project's top folder, under the name `team-rules.md`.");
        say("2. Add this line, on a line of its own, to the `CLAUDE.md` in the project's top folder. If there is no `CLAUDE.md`,");
        say("   make one:");
        say("");
        say("   ```");
        say("   @team-rules.md");
        say("   ```");
        say("");
        say("The copy has to be inside the project. Claude Code asks before it reads an `@` file from outside the project, and");
        say("`claude -p` passes over such a file without saying so.");
    }

    if has_hooks {
        say("");
        say("## The guardrails");
        say("");
        say("A guardrail is a script that Claude Code runs before it uses a tool. The script can stop that use and say why.");
        say("");
        for g in &read.guardrails {
            let tool = g.tool.as_deref().unwrap_or("");
            let tools = if tool.contains('|') { format!("the {} tools", tool.replace('|', ", ")) } else { format!("the {tool} tool") };
            say(&format!("- `{}`, before {tools}.", g.file));
            say(&format!("  Blocks: {}", g.blocks.as_deref().unwrap_or("")));
            say(&format!("  Purpose: {}", g.purpose.as_deref().unwrap_or("")));
        }
        say("");
        say("To remove a guardrail:");
        say("");
        say("- Plugin route: the guardrails are part of the plugin, so remove the plugin, as above. To keep the rest, use the copy");
        say("  route and leave that guardrail out.");
        say("- Copy route: delete its entry under `\"PreToolUse\"` in the project's `.claude/settings.json`, then delete its script");
        say("  from `.claude/hooks/`.");
        say("");
        say("In Claude Code, `/hooks` lists the guardrails a project has.");
    }
    lines.join("\n") + "\n"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_list_reads_as_a_sentence_does() {
        let s = |items: &[&str]| listed(&items.iter().map(|i| i.to_string()).collect::<Vec<_>>());
        assert_eq!((s(&[]), s(&["a"]), s(&["a", "b"]), s(&["a", "b", "c"])), ("".into(), "a".into(), "a and b".into(), "a, b and c".into()));
        assert_eq!(counted(1, "skill", "skills"), "1 skill");
        assert_eq!(counted(0, "skill", "skills"), "0 skills");
    }
}
