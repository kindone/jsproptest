/**
 * Contract: dependent generators should replay the same generated values and
 * shrink prefixes from the same seed, even when later generated domains depend
 * on earlier values. Different seeds should still explore different dependent
 * traces.
 *
 * Scope: this file focuses on `flatMap`, `chain`, and `chainTuple` random-state
 * behavior. Domain validity is asserted alongside replay so RNG regressions do
 * not hide behind identical invalid traces.
 *
 * Helpers: no-shrink generated seeds are the tested hyperparameter. Trace
 * collection uses public generation and shrink streams only.
 */

import { Gen, Property } from '../src'
import { collectSeededTrace, distinctSeedPairGen, seedGen } from './helpers'
import { DOMAINS, RUNS, SAMPLES, SIZES } from './run-config'

type FlatMapTrace = {
    outer: number
    values: number[]
}

function dependentFlatMapGen() {
    return Gen.interval(1, 5).flatMap(outer =>
        Gen.array(Gen.interval(-outer, outer), SIZES.fixedPair.min, SIZES.emptyToSmall.max).map(values => ({
            outer,
            values,
        }))
    )
}

function expectFlatMapTraceValid(trace: FlatMapTrace): void {
    expect(trace.outer).toBeGreaterThanOrEqual(1)
    expect(trace.outer).toBeLessThanOrEqual(5)
    expect(trace.values.length).toBeGreaterThanOrEqual(SIZES.fixedPair.min)
    expect(trace.values.length).toBeLessThanOrEqual(SIZES.emptyToSmall.max)
    trace.values.forEach(value => {
        expect(value).toBeGreaterThanOrEqual(-trace.outer)
        expect(value).toBeLessThanOrEqual(trace.outer)
    })
}

describe('dependent generator replay contracts', () => {
    it('flatMap replays generated dependent traces and shrink prefixes from the same seed', () => {
        const generator = dependentFlatMapGen()
        const property = new Property((seed: number) => {
            const first = collectSeededTrace(generator, seed, SAMPLES.dependentReplayTrace)
            const second = collectSeededTrace(generator, seed, SAMPLES.dependentReplayTrace)

            expect(second).toEqual(first)
            first.values.forEach(expectFlatMapTraceValid)
            first.shrinkPrefixes.flat().forEach(expectFlatMapTraceValid)
        })

        expect(property.example(DOMAINS.seed.min)).toBe(true)

        property
            .setConfig({ numRuns: RUNS.dependentReplay })
            .forAll(seedGen)
    })

    it('chain replays tuple-shaped dependent traces without losing the outer domain', () => {
        const generator = Gen.interval(2, 6).chain(outer => Gen.interval(outer, outer + 3))

        const property = new Property((seed: number) => {
            const first = collectSeededTrace(generator, seed, SAMPLES.dependentReplayTrace)
            const second = collectSeededTrace(generator, seed, SAMPLES.dependentReplayTrace)

            expect(second).toEqual(first)
            first.values.forEach(([outer, inner]) => {
                expect(outer).toBeGreaterThanOrEqual(2)
                expect(outer).toBeLessThanOrEqual(6)
                expect(inner).toBeGreaterThanOrEqual(outer)
                expect(inner).toBeLessThanOrEqual(outer + 3)
            })
            first.shrinkPrefixes.flat().forEach(([outer, inner]) => {
                expect(outer).toBeGreaterThanOrEqual(2)
                expect(outer).toBeLessThanOrEqual(6)
                expect(inner).toBeGreaterThanOrEqual(outer)
                expect(inner).toBeLessThanOrEqual(outer + 3)
            })
        })

        expect(property.example(DOMAINS.seed.min)).toBe(true)

        property
            .setConfig({ numRuns: RUNS.dependentReplay })
            .forAll(seedGen)
    })

    it('chainTuple replays multi-step dependent traces with each derived slot constrained by prior slots', () => {
        const generator = Gen.chainTuple(
            Gen.tuple(Gen.interval(0, 4), Gen.interval(0, 4)),
            ([left, right]) => Gen.interval(left + right, left + right + 4)
        )

        const property = new Property((seed: number) => {
            const first = collectSeededTrace(generator, seed, SAMPLES.dependentReplayTrace)
            const second = collectSeededTrace(generator, seed, SAMPLES.dependentReplayTrace)

            expect(second).toEqual(first)
            first.values.forEach(([left, right, derived]) => {
                expect(left).toBeGreaterThanOrEqual(0)
                expect(left).toBeLessThanOrEqual(4)
                expect(right).toBeGreaterThanOrEqual(0)
                expect(right).toBeLessThanOrEqual(4)
                expect(derived).toBeGreaterThanOrEqual(left + right)
                expect(derived).toBeLessThanOrEqual(left + right + 4)
            })
        })

        expect(property.example(DOMAINS.seed.min)).toBe(true)

        property
            .setConfig({ numRuns: RUNS.dependentReplay })
            .forAll(seedGen)
    })

    it('different seeds explore distinct dependent flatMap traces', () => {
        const generator = dependentFlatMapGen()
        const property = new Property(([firstSeed, secondSeed]: [number, number]) => {
            const first = collectSeededTrace(generator, firstSeed, SAMPLES.dependentReplayTrace)
            const second = collectSeededTrace(generator, secondSeed, SAMPLES.dependentReplayTrace)

            expect(second.values).not.toEqual(first.values)
        })

        expect(property.example([DOMAINS.seed.min, DOMAINS.seed.min + 1])).toBe(true)

        property
            .setConfig({ numRuns: RUNS.dependentReplay })
            .forAll(distinctSeedPairGen)
    })
})
