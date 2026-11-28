// Fails a pull request description whose QA links are missing, hand-written or in the wrong format.
// Usage: node check.mjs <description.md>   (or `-` to read stdin)
import { readFile } from 'node:fs/promises'
import { text } from 'node:stream/consumers'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { decode } from './runner.mjs'

// Kinds that survive a wording or translation change.
const STABLE_KINDS = ['id', 'data-testid', 'name']

/** One line per target that picks its control by what the screen says. */
export const fragileTargets = (plan) =>
  plan.steps.flatMap((step, index) =>
    [step.target, step.destination, step.expect?.target]
      .filter((target) => target && !STABLE_KINDS.some((kind) => kind in target))
      .map((target) => `step ${index + 1} "${step.label}": ${JSON.stringify(target)}`),
  )

const DATABASE_ID = /(?:^|[^a-f0-9])(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-f0-9]{24})(?![a-f0-9])/i
const MACHINE_PATH = /(?:^|[\s"'])\/(?:Users|home|private\/tmp|tmp|var\/folders)\/|(?:^|[\s"'])[a-z]:\\/i
const NUMERIC_PATH_SEGMENT = /\/\d+(?=\/|[?#]|$)/
const NUMERIC_ID_QUERY = /[?&](?:id|[\w-]*(?:_id|-id|Id|ID))=\d+(?=[&#]|$)/

function portableValue(value, field, isRoute = false) {
  if (typeof value !== 'string') return []
  let decoded = value
  try {
    decoded = decodeURIComponent(value)
  } catch {
    // Literal percent signs are valid input data.
  }
  if (DATABASE_ID.test(decoded)) return [`${field} contains a hard-coded database ID`]
  if (MACHINE_PATH.test(decoded)) return [`${field} contains a machine-local file path`]
  if (isRoute && (NUMERIC_PATH_SEGMENT.test(decoded) || NUMERIC_ID_QUERY.test(decoded))) {
    return [`${field} contains a numeric record route or ID parameter`]
  }
  return []
}

/** Reject common captured IDs and file paths while allowing normal fixture names and form values. */
export function portabilityFindings(plan) {
  const findings = [
    ...portableValue(plan.start, 'start', true),
    ...portableValue(plan.prerequisites, 'prerequisites'),
  ]
  for (const [index, step] of plan.steps.entries()) {
    const field = `step ${index + 1}`
    findings.push(
      ...portableValue(step.value, `${field} value`, step.action === 'navigate'),
      ...portableValue(step.expect?.url, `${field} expected URL`, true),
      ...portableValue(step.file?.name, `${field} file name`),
    )
    const groups = [
      ['target', step.target],
      ['destination', step.destination],
      ['expected target', step.expect?.target],
      ['form value', step.values],
      ['expectation', { text: step.expect?.text, contains: step.expect?.contains, value: step.expect?.value }],
    ]
    for (const [group, values] of groups) {
      for (const [key, value] of Object.entries(values ?? {})) {
        findings.push(...portableValue(value, `${field} ${group} ${key}`))
      }
    }
  }
  return findings
}

// The only exception, stated under the flow where a reviewer sees it.
const TEXT_TARGET_REASON = /^Text target: \S/

/** The one way a QA link is written in a pull request. */
export const linkLine = (url) => `[Open the QA flow](${url.replaceAll('(', '%28').replaceAll(')', '%29')})`

const LINK_FORMAT = linkLine('<host><start path>?_qa_plan=<token>')
const LINK_LINE = /^\[Open the QA flow\]\((https?:\/\/[^\s()<>]+)\)$/
const FLOW_HEADING = /^### Flow \d+ — \S/
const NO_FLOW = /^No browser flow: \S/

/** Lines outside fenced code blocks, so an example in a fence is not read as the guide. */
function proseLines(markdown) {
  let fenced = false
  return markdown.split(/\r?\n/).filter((line) => {
    const isFence = /^\s*(```|~~~)/.test(line)
    if (isFence) fenced = !fenced
    return !isFence && !fenced
  })
}

/** Split lines into blocks, each starting at a line that matches. Earlier lines are dropped. */
function blocksFrom(lines, starts) {
  return lines.reduce((blocks, line) => {
    if (starts.test(line)) return [...blocks, [line]]
    if (blocks.length) blocks.at(-1).push(line)
    return blocks
  }, [])
}

async function linkProblem(url, hasTextTargetReason) {
  const link = new URL(url)
  const token = link.searchParams.get('_qa_plan')
  if (!token) return 'the link has no _qa_plan token'
  let plan
  try {
    plan = await decode(token)
  } catch (error) {
    return `the link does not decode: ${error.message}`
  }
  const start = new URL(plan.start || '/', link.origin)
  if (start.pathname !== link.pathname) return `the link opens ${link.pathname}, but its plan starts at ${start.pathname}`
  const linkQuery = new URLSearchParams(link.search)
  linkQuery.delete('_qa_plan')
  const route = linkQuery.size ? `${link.pathname}?${linkQuery}` : link.pathname
  const portability = [
    ...portableValue(route, 'link route', true),
    ...portabilityFindings(plan),
  ]
  if (portability.length) return `use stable seeded keys and open records through the UI: ${portability.join('; ')}`
  const fragile = hasTextTargetReason ? [] : fragileTargets(plan)
  if (fragile.length) return `add a data-testid and target it instead of wording: ${fragile.join('; ')}`
  return null
}

async function flowProblems([heading, ...lines]) {
  if (!FLOW_HEADING.test(heading)) return [`"${heading}": a flow heading is "### Flow <number> — <title>"`]
  const links = lines.map((line) => LINK_LINE.exec(line.trim())).filter(Boolean)
  if (links.length !== 1) {
    return [`"${heading}": needs exactly one line "${LINK_FORMAT}", found ${links.length}`]
  }
  const hasTextTargetReason = lines.some((line) => TEXT_TARGET_REASON.test(line.trim()))
  const problem = await linkProblem(links[0][1], hasTextTargetReason)
  return problem ? [`"${heading}": ${problem}`] : []
}

/** Every problem with the `## QA` section of a pull request description. Empty means it passes. */
export async function checkQaSection(markdown) {
  const sections = blocksFrom(proseLines(markdown), /^## /).filter(([heading]) => heading.trim() === '## QA')
  if (sections.length !== 1) return [`needs exactly one "## QA" section, found ${sections.length}`]

  const [section] = sections
  const placeholders = section
    .filter((line) => /<\s*flow link/i.test(line))
    .map((line) => `placeholder left in place of a link: "${line.trim()}"`)
  const flows = blocksFrom(section, /^### /).filter(([heading]) => /^### Flow\b/i.test(heading))
  if (!flows.length) {
    const declaresNone = section.some((line) => NO_FLOW.test(line))
    return declaresNone ? placeholders : [...placeholders, 'has no flow: add flows, or a line "No browser flow: <reason>"']
  }
  const problems = await Promise.all(flows.map(flowProblems))
  return [...placeholders, ...problems.flat()]
}

/** Match each published link to a completed clean replay at the requested commit. */
export async function replayFindings(markdown, replays, head) {
  const [section] = blocksFrom(proseLines(markdown), /^## /).filter(([heading]) => heading.trim() === '## QA')
  const links = section.map((line) => LINK_LINE.exec(line.trim())?.[1]).filter(Boolean)
  const problems = await Promise.all(links.map(async (url) => {
    const token = new URL(url).searchParams.get('_qa_plan')
    const plan = await decode(token)
    const replay = replays.find((entry) => entry.url === url && entry.head === head)
    if (!replay?.seed?.trim()) return `"${plan.title}": missing clean replay with its seed command at ${head}`
    const report = replay.report
    const results = report?.results ?? []
    const reportUrl = report?.env?.url
    const reportToken = reportUrl && new URL(reportUrl, url).searchParams.get('_qa_plan')
    const complete = results.length === plan.steps.length &&
      results.every((result, index) => result.step === index + 1 && result.status === 'passed')
    if (reportToken !== token || report.plan !== plan.id || !complete) {
      return `"${plan.title}": replay must match the link and pass all ${plan.steps.length} steps`
    }
    return null
  }))
  return problems.filter(Boolean)
}

const isCommand = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isCommand) {
  const { positionals: [path], values } = parseArgs({
    allowPositionals: true,
    options: { replays: { type: 'string' }, head: { type: 'string' } },
  })
  if (!path || Boolean(values.replays) !== Boolean(values.head)) {
    throw Error('Usage: node check.mjs <description.md|-> [--replays <reports.json> --head <sha>]')
  }
  const markdown = path === '-' ? await text(process.stdin) : await readFile(path, 'utf8')
  const problems = await checkQaSection(markdown)
  if (!problems.length && values.replays) {
    const replays = JSON.parse(await readFile(values.replays, 'utf8'))
    problems.push(...await replayFindings(markdown, replays, values.head))
  }
  problems.forEach((problem) => console.error(`QA guide: ${problem}`))
  if (problems.length) process.exitCode = 1
  else console.log('QA guide: passed')
}
