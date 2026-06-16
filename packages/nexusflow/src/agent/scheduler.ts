import type { ProviderID, ModelID } from "@/provider/schema"

export interface Task {
  readonly prompt: string
  readonly description: string
  readonly agent: string
  readonly background?: boolean
  readonly model?: {
    readonly providerID: ProviderID
    readonly modelID: ModelID
  }
}

export interface PlanInput {
  readonly text: string
  readonly agent: string
  readonly availableAgents?: readonly string[]
  readonly model?: {
    readonly providerID: ProviderID
    readonly modelID: ModelID
  }
  readonly background: boolean
}

const explicitParallelIntent = /\b(parallel|concurrent|simultaneous|background|independent|split(?:\s+up)?|decompose)\b/i
const taskishLine = /^\s*(?:[-*]|\d+[.)])\s+(.+?)\s*$/
const sentenceBoundary = /(?:\s*;\s*|\s*,\s*(?:and\s+)?|\s+\band\b\s+)/i
const actionWords =
  "(?:add|analyze|audit|build|check|create|debug|design|diagnose|enhance|find|fix|implement|improve|inspect|install|list|locate|make|read|refactor|repair|review|run|solve|test|update|write)"
const actionStart = new RegExp(`^${actionWords}\\b`, "i")
const prefixedAction = new RegExp(`^.*?:\\s*(${actionWords}\\b.*)$`, "i")
const orchestratorAgents = new Set(["project-manager", "planner"])
const githubWorkflowIntent =
  /\b(?:github\s+(?:actions?|workflows?|issues?|prs?|pull requests?|labels?|releases?|branch protection)|(?:issues?|prs?|pull requests?|labels?|releases?)\s+(?:on|in|from)\s+github|codeowners)\b/i
const domainRules = [
  { agent: "react-specialist", label: "React/frontend", pattern: /\b(react|tsx|jsx|component|hook|frontend|ui)\b/i },
  { agent: "nextjs-specialist", label: "Next.js", pattern: /\b(next\.?js|app router|server component|route handler)\b/i },
  { agent: "typescript-specialist", label: "TypeScript", pattern: /\b(typecheck|typescript|tsgo|tsc|types?)\b/i },
  { agent: "testing-frontend", label: "frontend testing", pattern: /\b(test|tests|vitest|playwright|testing library)\b/i },
  { agent: "vite-specialist", label: "Vite/build", pattern: /\b(vite|electron-vite|bundle|hmr|build)\b/i },
  { agent: "ui-designer", label: "UI design", pattern: /\b(ui|ux|design|layout|polish|visual|settings page|responsive|css)\b/i },
  { agent: "frontend-engineer", label: "frontend engineering", pattern: /\b(frontend app|web app|react 19|next 15)\b/i },
  { agent: "nodejs-specialist", label: "Node/Bun backend", pattern: /\b(node|bun|hono|server|backend|api)\b/i },
  { agent: "api-architect", label: "API architecture", pattern: /\b(openapi|api spec|endpoint|contract|rest|graphql)\b/i },
  { agent: "supabase-specialist", label: "Supabase", pattern: /\b(supabase|rls|edge function)\b/i },
  { agent: "database-architect", label: "database", pattern: /\b(database|schema|migration|drizzle|sql|sqlite)\b/i },
  { agent: "security-specialist", label: "security", pattern: /\b(security|auth|secret|xss|csrf|owasp)\b/i },
  { agent: "devops-specialist", label: "DevOps/deploy", pattern: /\b(deploy|docker|ci|cd|pipeline|hosting|release)\b/i },
  {
    agent: "github-specialist",
    label: "GitHub",
    pattern: githubWorkflowIntent,
  },
  { agent: "performance-specialist", label: "performance", pattern: /\b(performance|slow|lighthouse|memory|render)\b/i },
  { agent: "accessibility-specialist", label: "accessibility", pattern: /\b(accessibility|a11y|aria|keyboard|screen reader)\b/i },
  { agent: "seo-specialist", label: "SEO", pattern: /\b(seo|metadata|canonical|schema markup|sitemap)\b/i },
  { agent: "aeo-specialist", label: "AEO", pattern: /\b(aeo|answer engine|ai answer|featured answer)\b/i },
  { agent: "geo-specialist", label: "GEO", pattern: /\b(geo|generative search|llm search|ai search)\b/i },
  { agent: "content-seo-writer", label: "SEO content", pattern: /\b(content brief|blog|article|copy|landing page copy)\b/i },
  { agent: "shopify-theme-specialist", label: "Shopify", pattern: /\b(shopify|liquid|theme|dawn)\b/i },
  { agent: "shopify-section-builder", label: "Shopify sections", pattern: /\b(shopify section|section schema|liquid section)\b/i },
  { agent: "shopify-app-developer", label: "Shopify app", pattern: /\b(shopify app|admin api|app bridge)\b/i },
  { agent: "shopify-seo-optimizer", label: "Shopify SEO", pattern: /\b(shopify seo|product seo|collection seo)\b/i },
  { agent: "wordpress-theme-developer", label: "WordPress", pattern: /\b(wordpress|gutenberg|woocommerce|wp)\b/i },
  { agent: "wordpress-plugin-developer", label: "WordPress plugins", pattern: /\b(wordpress plugin|wp plugin|shortcode)\b/i },
  { agent: "wordpress-woocommerce-specialist", label: "WooCommerce", pattern: /\b(woocommerce|woo commerce|checkout block)\b/i },
  { agent: "brand-strategist", label: "brand strategy", pattern: /\b(brand|positioning|identity|voice|messaging)\b/i },
  { agent: "growth-hacker", label: "growth", pattern: /\b(growth|funnel|activation|retention|experiment)\b/i },
  { agent: "analytics-specialist", label: "analytics", pattern: /\b(analytics|ga4|tracking|metric|dashboard)\b/i },
  { agent: "prompt-engineer", label: "prompt quality", pattern: /\b(prompt|agent prompt|system prompt|instructions)\b/i },
]

export function plan(input: PlanInput) {
  const items = extractItems(input.text)
  if (items.length > 1 && (explicitParallelIntent.test(input.text) || hasTaskList(input.text))) {
    return items.slice(0, 4).map((item) => task(input, item, describe(item), domainAgent(input, item) ?? input.agent))
  }

  if (!orchestratorAgents.has(input.agent)) return []
  const matched = domainRules.filter((rule) => rule.pattern.test(input.text))
  const routable = matched.filter((rule) => isAvailable(input, rule.agent))
  return (routable.length > 0 ? routable : matched.slice(0, 1).map((rule) => ({ ...rule, agent: resolveAgent(input, rule.agent) })))
    .filter((rule, index, rules) => rules.findIndex((item) => item.agent === rule.agent) === index)
    .slice(0, 4)
    .map((rule) =>
      task(
        input,
        [
          `Focus on the ${rule.label} part of this request:`,
          "",
          input.text,
        ].join("\n"),
        `route ${rule.label.toLowerCase()}`,
        rule.agent,
      ),
    )
}

function task(input: PlanInput, prompt: string, description: string, agent: string) {
  return {
    prompt: [
      prompt,
      "",
      "Load any applicable local skills for your domain before doing the work.",
      "Before finishing, self-review your answer for correctness, missing validation, unclear assumptions, and user-facing polish.",
      "Return a professional human-readable handoff with: scope handled, files inspected or changed, validation performed, concrete findings, unresolved risks, and recommended next action.",
      "If an external credential or integration is missing, do not fail noisily; explain the missing setup and continue with local evidence where possible.",
    ].join("\n"),
    description,
    agent: resolveAgent(input, agent),
    background: input.background,
    ...(input.model ? { model: input.model } : {}),
  }
}

function domainAgent(input: PlanInput, text: string) {
  return domainRules.find((rule) => rule.pattern.test(text) && isAvailable(input, rule.agent))?.agent
}

function resolveAgent(input: PlanInput, agent: string) {
  if (isAvailable(input, agent)) return agent
  if (isAvailable(input, "general")) return "general"
  return input.agent
}

function isAvailable(input: PlanInput, agent: string) {
  return !input.availableAgents || input.availableAgents.includes(agent)
}

function extractItems(text: string) {
  const list = text
    .split(/\r?\n/)
    .map((line) => line.match(taskishLine)?.[1]?.trim())
    .filter((item): item is string => Boolean(item && actionStart.test(item)))
  if (list.length > 1) return list

  if (!explicitParallelIntent.test(text)) return []
  return text
    .split(sentenceBoundary)
    .map((item) => item.trim())
    .map((item) => item.replace(prefixedAction, "$1"))
    .filter((item) => item.length > 12 && actionStart.test(item))
}

function hasTaskList(text: string) {
  return text
    .split(/\r?\n/)
    .filter((line) => taskishLine.test(line))
    .length > 1
}

function describe(text: string) {
  return text
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .join(" ")
    .toLowerCase()
}

export * as AgentScheduler from "./scheduler"
