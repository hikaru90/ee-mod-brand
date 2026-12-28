import { expect, it } from 'vitest'
import { newId } from './new-id'
import { designIdSchema } from './types'

it('makes a valid id from any name, and never one that is taken', () => {
  expect(newId('Große Überschrift', [], 'type')).toBe('grosse-uberschrift')
  expect(newId('2 Points', [], 'layout')).toBe('points')
  expect(newId('日本', [], 'color')).toBe('color')
  expect(newId('Pill', ['pill', 'pill-2'], 'part')).toBe('pill-3')
  expect(designIdSchema.safeParse(newId('x'.repeat(80), [], 'part')).success).toBe(true)
})
