// Fails a pull request description whose QA links are missing, hand-written or in the wrong format.
// Usage: node check.mjs <description.md>   (or `-` to read stdin)
import { readFile } from 'node:fs/promises'
import { text } from 'node:stream/consumers'
import { pathToFileURL } from 'node:url'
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

const isCommand = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isCommand) {
  const [path] = process.argv.slice(2)
  if (!path) throw Error('Usage: node check.mjs <description.md|->')
  const markdown = path === '-' ? await text(process.stdin) : await readFile(path, 'utf8')
  const problems = await checkQaSection(markdown)
  problems.forEach((problem) => console.error(`QA guide: ${problem}`))
  if (problems.length) process.exitCode = 1
  else console.log('QA guide: passed')
}
