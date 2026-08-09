/**
 * Contract: deterministic examples, finite matrices, fluent configuration, and
 * generated `forAll()` runs should compose without hidden coupling. Deterministic
 * witnesses do not consume generated-run budgets, and the latest explicit
 * configuration wins before generated execution starts.
 *
 * Scope: this file adapts the API-composition lessons from richer decorator
 * suites to jsproptest's fluent `Property` API.
 *
 * Helpers: deterministic witnesses are explicit. Generated runs use `Gen.just`
 * when counting calls so the execution budget is the only moving part.
 */

import { Gen, Property } from '../src'
import { RUNS } from './run-config'

describe('property API composition contracts', () => {
    it('examples and matrices stay separate from the generated forAll run budget', () => {
        const seen: number[] = []
        const property = new Property((value: number) => {
            seen.push(value)
            return true
        })

        expect(property.example(0)).toBe(true)
        expect(property.matrix([1, 2])).toBe(true)
        expect(
            property
                .setConfig({ numRuns: RUNS.smoke })
                .forAll(Gen.just(3))
        ).toBe(true)

        expect(seen).toEqual([0, 1, 2, ...Array(RUNS.smoke).fill(3)])
    })

    it('later fluent configuration overrides earlier batch configuration before generated execution', () => {
        let batchThenFluentRuns = 0
        const batchThenFluent = new Property((_value: number) => {
            batchThenFluentRuns++
            return true
        })

        expect(
            batchThenFluent
                .setConfig({ numRuns: RUNS.smoke })
                .setNumRuns(RUNS.tiny)
                .forAll(Gen.just(1))
        ).toBe(true)
        expect(batchThenFluentRuns).toBe(RUNS.tiny)

        let fluentThenBatchRuns = 0
        const fluentThenBatch = new Property((_value: number) => {
            fluentThenBatchRuns++
            return true
        })

        expect(
            fluentThenBatch
                .setNumRuns(RUNS.tiny)
                .setConfig({ numRuns: RUNS.smoke })
                .forAll(Gen.just(1))
        ).toBe(true)
        expect(fluentThenBatchRuns).toBe(RUNS.smoke)
    })

    it('deterministic failures stop at their own boundary and do not trigger generated runs', () => {
        const seen: number[] = []
        const property = new Property((value: number) => {
            seen.push(value)
            return value > 0
        })

        expect(property.example(0)).toBe(false)
        expect(seen).toEqual([0])

        expect(() => property.matrix([-1, 1, 2])).toThrow(/matrix: property failed/)
        expect(seen).toEqual([0, -1])
    })
})
