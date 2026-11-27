import { readFile } from 'node:fs/promises'
import { linkLine } from './check.mjs'
import { encode } from './runner.mjs'

const args = process.argv.slice(2)
const plans = args.filter((arg) => arg.endsWith('.json'))
const base = args.find((arg) => /^https?:\/\//.test(arg)) || 'http://localhost:3000'
if (!plans.length) throw Error('Usage: node encode.mjs <plan.json>... [base-url]')

const budget = Number(process.env.QA_URL_BUDGET || 8000)
const build = async (path) => {
  const plan = JSON.parse(await readFile(path, 'utf8'))
  const url = new URL(plan.start || '/', base)
  url.searchParams.set('_qa_plan', await encode(plan))
  if (url.href.length > budget)
    throw Error(`URL is ${url.href.length} characters (budget ${budget}); split into smaller plans`)
  return { title: plan.title, url: url.href }
}

const results = await Promise.all(
  plans.map(async (path) => {
    try {
      return { ...(await build(path)), ok: true }
    } catch (error) {
      return { ok: false, path, message: error.message }
    }
  }),
)
const ok = results.filter((result) => result.ok)
const failed = results.filter((result) => !result.ok)
// Printed ready to paste into the pull request, in the only form check.mjs accepts.
const format = plans.length === 1 ? ({ url }) => linkLine(url) : ({ title, url }) => `${title}\t${linkLine(url)}`
const lines = ok.map(format)
if (lines.length) console.log(lines.join('\n'))
failed.forEach(({ path, message }) => console.error(`${path}: ${message}`))
if (failed.length) process.exitCode = 1
