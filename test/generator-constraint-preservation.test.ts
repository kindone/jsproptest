/**
 * Contract: generator constraints should survive not only root generation but
 * also public shrink-tree traversal after maps, filters, containers, and
 * dependent combinators. Shrinking must not produce values outside the public
 * domain promised by the generator expression.
 *
 * Scope: this file focuses on transformed primitive domains, constrained
 * containers, nested structures, and dependent chain/flatMap relationships.
 *
 * Helpers: generated no-shrink seeds select root examples. `expectShrinkTreeValues`
 * walks bounded public shrink streams and checks every visited value.
 */

import { Gen, Property, Random } from '../src'
import { expectShrinkTreeValues, seedGen, seededRandom } from './helpers'
import { DOMAINS, RUNS, SAMPLES, SIZES } from './run-config'

function expectIntegerInRange(value: number, min: number, max: number): void {
    expect(Number.isInteger(value)).toBe(true)
    expect(value).toBeGreaterThanOrEqual(min)
    expect(value).toBeLessThanOrEqual(max)
}

describe('generator constraint preservation', () => {
    it('mapped and filtered integer shrink trees preserve their transformed domains', () => {
        const additiveOffset = 10
        const additive = Gen.interval(5, 15).map(value => value + additiveOffset)
        const filtered = Gen.interval(DOMAINS.filteredMultiple.min, DOMAINS.filteredMultiple.max)
            .filter(value => value % DOMAINS.filteredMultiple.divisor === 0)

        const property = new Property((seed: number) => {
            const additiveRoot = additive.generate(seededRandom(seed))
            expectShrinkTreeValues(
                additiveRoot,
                value => Number.isInteger(value) && value >= 15 && value <= 25
            )

            const filteredRoot = filtered.generate(seededRandom(seed + 1))
            expectShrinkTreeValues(
                filteredRoot,
                value =>
                    Number.isInteger(value) &&
                    value >= DOMAINS.filteredMultiple.min &&
                    value <= DOMAINS.filteredMultiple.max &&
                    value % DOMAINS.filteredMultiple.divisor === 0
            )
        })

        expect(property.example(DOMAINS.seed.min)).toBe(true)

        property
            .setConfig({ numRuns: RUNS.smoke })
            .forAll(seedGen)
    })

    it('string and collection shrink trees preserve size and element constraints', () => {
        const printable = Gen.printableAsciiString(SIZES.fixedPair.min, SIZES.emptyToSmall.max)
        const arrays = Gen.array({
            elemGen: Gen.interval(DOMAINS.narrowElement.min, DOMAINS.narrowElement.max),
            minSize: SIZES.fixedPair.min,
            maxSize: SIZES.emptyToSmall.max,
        })
        const dictionaries = Gen.dict({
            keyGen: Gen.asciiString(SIZES.fixedPair.min, SIZES.emptyToSmall.max),
            elemGen: Gen.interval(DOMAINS.weightedChoiceLow.min, DOMAINS.weightedChoiceHigh.max),
            minSize: 1,
            maxSize: 3,
        })

        const property = new Property((seed: number) => {
            expectShrinkTreeValues(printable.generate(seededRandom(seed)), value => {
                return (
                    value.length >= SIZES.fixedPair.min &&
                    value.length <= SIZES.emptyToSmall.max &&
                    [...value].every(char => {
                        const code = char.charCodeAt(0)
                        return code >= 0x20 && code <= 0x7f
                    })
                )
            })

            expectShrinkTreeValues(arrays.generate(seededRandom(seed + 1)), values => {
                return (
                    values.length >= SIZES.fixedPair.min &&
                    values.length <= SIZES.emptyToSmall.max &&
                    values.every(value => value >= DOMAINS.narrowElement.min && value <= DOMAINS.narrowElement.max)
                )
            })

            expectShrinkTreeValues(dictionaries.generate(seededRandom(seed + 2)), dict => {
                const entries = Object.entries(dict)
                return (
                    entries.length >= 1 &&
                    entries.length <= 3 &&
                    entries.every(([key, value]) => {
                        return (
                            key.length >= SIZES.fixedPair.min &&
                            key.length <= SIZES.emptyToSmall.max &&
                            value >= DOMAINS.weightedChoiceLow.min &&
                            value <= DOMAINS.weightedChoiceHigh.max
                        )
                    })
                )
            })
        })

        expect(property.example(DOMAINS.seed.min)).toBe(true)

        property
            .setConfig({ numRuns: RUNS.smoke })
            .forAll(seedGen)
    })

    it('dependent chain and flatMap shrink trees preserve cross-value constraints', () => {
        const chainGen = Gen.interval(2, 6).chain(outer => Gen.array(Gen.interval(outer, outer + 2), 1, 3))
        const flatMapGen = Gen.interval(1, 5).flatMap(outer =>
            Gen.array(Gen.interval(-outer, outer), SIZES.fixedPair.min, SIZES.emptyToSmall.max).map(values => ({
                outer,
                values,
            }))
        )

        const property = new Property((seed: number) => {
            expectShrinkTreeValues(chainGen.generate(seededRandom(seed)), ([outer, values]) => {
                return (
                    outer >= 2 &&
                    outer <= 6 &&
                    values.length >= 1 &&
                    values.length <= 3 &&
                    values.every(value => value >= outer && value <= outer + 2)
                )
            })

            expectShrinkTreeValues(flatMapGen.generate(seededRandom(seed + 1)), ({ outer, values }) => {
                return (
                    outer >= 1 &&
                    outer <= 5 &&
                    values.length >= SIZES.fixedPair.min &&
                    values.length <= SIZES.emptyToSmall.max &&
                    values.every(value => value >= -outer && value <= outer)
                )
            })
        })

        expect(property.example(DOMAINS.seed.min)).toBe(true)

        property
            .setConfig({ numRuns: RUNS.smoke })
            .forAll(seedGen)
    })

    it('fresh generated roots keep collection constraints across ordinary exploration', () => {
        const generator = Gen.array({
            elemGen: Gen.interval(DOMAINS.smallNatural.min, DOMAINS.smallNatural.max),
            minSize: SIZES.fixedPair.min,
            maxSize: SIZES.emptyToSmall.max,
        }).filter(values => values.every(value => value % 2 === 0))

        const random = new Random()
        for (let i = 0; i < SAMPLES.constraintRoots; i++) {
            const root = generator.generate(random)
            root.value.forEach(value => {
                expectIntegerInRange(value, DOMAINS.smallNatural.min, DOMAINS.smallNatural.max)
                expect(value % 2).toBe(0)
            })
            expect(root.value.length).toBeGreaterThanOrEqual(SIZES.fixedPair.min)
            expect(root.value.length).toBeLessThanOrEqual(SIZES.emptyToSmall.max)
        }
    })
})
