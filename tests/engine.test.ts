import { test } from 'vitest'
import { rulesCases, simulate } from './engine-cases'

test('rules, visibility and all tutorial scenarios', rulesCases)
test('2,000 seeded bot games across every seat count and both variants', () => simulate(2000, 100), 120000)
