# Skills

My agent skills, organized skills-first: the `skills/` tree is the source of truth, and the Claude Code plugin ships exactly the promoted buckets. Structure follows [mattpocock/skills](https://github.com/mattpocock/skills).

## Installation

```bash
# Step 1: Add the marketplace
/plugin marketplace add mohammed-io/skills

# Step 2: Install the plugin
/plugin install mohammed-skills --marketplace mohammed-io/skills
```

## Repository Structure

```
skills/
├── skills/                            # Source of truth
│   ├── engineering/                   # PROMOTED — code style and QA
│   ├── medical/                       # PROMOTED — clinical decision support
│   │   ├── README.md
│   │   └── doctor-diagnose-assistant/
│   ├── in-progress/                   # Beta — public, feedback wanted, NOT in the plugin
│   ├── skill-self-improvement/        # Skills that improve these skills, NOT in the plugin
│   ├── misc/                          # Kept but rarely used, NOT in the plugin
│   └── deprecated/                    # Retired skills, kept for reference
│       ├── README.md
│       └── work-tracking/             # Deprecated 2026: no longer needed in 2026 agents
├── agents/                            # Specialty agents (medical)
├── commands/                          # Slash commands
├── .claude-plugin/
│   ├── marketplace.json               # Repo's own marketplace (source: "./")
│   └── plugin.json                    # Ships exactly the promoted skills
└── README.md
```

## Buckets

Skills live in bucket folders along two axes: what they are for, and their promotion status.

| Bucket | Status | Shipped in plugin |
|---|---|---|
| `engineering/` | Promoted | Yes |
| `medical/` | Promoted | Yes |
| `in-progress/` | Beta | No |
| `skill-self-improvement/` | Improves other skills | No |
| `misc/` | Kept, not promoted | No |
| `deprecated/` | Retired | No |

Every bucket has a `README.md` listing its skills with one-line descriptions. Promoted skills must appear in `.claude-plugin/plugin.json`'s `skills` array; nothing else ships.

## Skills

### Engineering

Installed with the plugin as `/mohammed-skills:<skill>`. See `skills/engineering/README.md`.

- **Code Guidelines** — flat, boring, explicit code style for agents; the project's `CODE_GUIDELINES.md` wins.
- **Setup Code Guidelines** — run once per project: surveys the code, asks you about taste forks, writes `CODE_GUIDELINES.md`.
- **QA Guide Wizard** — guided browser QA flows and backend verification from PR changes, self-configured per project.
- **Setup QA Guide Wizard** — run once per project: adds the runner script to the app (not production) and defines how QA appears on pull requests.
- **QA Challenge** — challenge a change's assumptions, break it, and prove it recovers.
- **UI Gate** — blocking gate for UI changes and screenshots: real rendered screens, light and dark, no picture on failure.
- **Setup UI Gate** — run once per project: writes the gate's config and context.

### Medical

Clinical decision support. **For qualified healthcare professionals only — informational use, not a replacement for clinical judgment.**

- **Doctor Diagnose Assistant** — Interactive assistant that systematically gathers patient information through structured questioning, provides differential diagnoses, and coordinates specialist consultations across 20+ medical specialties (via `/doctor-diagnose-assistant`).

**Specialties:** Cardiology, Pulmonology, Gastroenterology, Neurology, Nephrology, Endocrinology, Infectious Disease, Hematology/Oncology, Psychiatry, Clinical Psychology, Emergency Medicine, Surgery, Pediatrics, OB/GYN, Geriatrics, Dermatology, Urology, Rheumatology, Pharmacology

### In Progress (beta, not shipped)

Public for feedback, not installed by the plugin. See `skills/in-progress/README.md`.

- **UI SDK** — build with `@ui-sdk/*` components and behaviors, agent-ready via createAgent/WebMCP.

### Skill Self-Improvement (not shipped)

Not installed by the plugin. See `skills/skill-self-improvement/README.md`.

- **Improve Code Guidelines** — run as a command: surgically improves the two code-guidelines skills on code shape only.

### Deprecated

- **Work Tracking** — Enforced work-tracking files before code changes. **Deprecated 2026:** no longer needed — 2026 coding agents track work natively. Kept in `skills/deprecated/` for reference; not installed by the plugin.

## License

MIT
