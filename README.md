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
│   ├── medical/                       # PROMOTED — clinical decision support
│   │   ├── README.md
│   │   └── doctor-diagnose-assistant/
│   ├── in-progress/                   # Beta — public, feedback wanted, NOT in the plugin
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
| `medical/` | Promoted | Yes |
| `in-progress/` | Beta | No |
| `misc/` | Kept, not promoted | No |
| `deprecated/` | Retired | No |

Every bucket has a `README.md` listing its skills with one-line descriptions. Promoted skills must appear in `.claude-plugin/plugin.json`'s `skills` array; nothing else ships.

## Skills

### Medical

Clinical decision support. **For qualified healthcare professionals only — informational use, not a replacement for clinical judgment.**

- **Doctor Diagnose Assistant** — Interactive assistant that systematically gathers patient information through structured questioning, provides differential diagnoses, and coordinates specialist consultations across 20+ medical specialties (via `/doctor-diagnose-assistant`).

**Specialties:** Cardiology, Pulmonology, Gastroenterology, Neurology, Nephrology, Endocrinology, Infectious Disease, Hematology/Oncology, Psychiatry, Clinical Psychology, Emergency Medicine, Surgery, Pediatrics, OB/GYN, Geriatrics, Dermatology, Urology, Rheumatology, Pharmacology

### In Progress (beta, not shipped)

Public for feedback, not installed by the plugin. See `skills/in-progress/README.md`.

- **Code Guidelines** — universal code discipline (guard clauses, naming, service objects, tests, migrations, review conduct) merged with per-project `CODE_GUIDELINES.md`: setup surveys good/bad patterns and taste forks, you pick, defaults to simpler / less nesting / fewer comments.
- **QA Guide Wizard** — guided browser QA flows and backend verification from PR changes, self-configured per project.
- **UI SDK** — build with `@ui-sdk/*` components and behaviors, agent-ready via createAgent/WebMCP.

### Deprecated

- **Work Tracking** — Enforced work-tracking files before code changes. **Deprecated 2026:** no longer needed — 2026 coding agents track work natively. Kept in `skills/deprecated/` for reference; not installed by the plugin.

## License

MIT
