import { test } from 'vitest'
import { briarCases,winCampaign } from './briar-cases'

test('rules, preparation, combat, armor, deck generation, tutorial and plot isolation',briarCases)
test('complete campaign level and lose an undefended field',winCampaign)
