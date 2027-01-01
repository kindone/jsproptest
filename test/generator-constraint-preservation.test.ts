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

import { Gen, Property, Random, Shrinkable, Stream } from '../src'
import { expectShrinkTreeValues, seedGen, seededRandom } from './helpers'
import { DOMAINS, RUNS, SAMPLES, SIZES } from './run-config'
import { MAX_DISTINCT_GENERATION_ATTEMPTS } from '../src/generator/distinct'
import { GenerationError } from '../src/util/error'
import { shrinkableDictionary } from '../src/shrinker/dictionary'
import { shrinkableString } from '../src/shrinker/string'

function expectIntegerInRange(value: number, min: number, max: number): void {
    expect(Number.isInteger(value)).toBe(true)
    expect(value).toBeGreaterThanOrEqual(min)
    expect(value).toBeLessThanOrEqual(max)
}

type ImpossibleDistinctContainerCase = {
    name: string
    create: () => ReturnType<typeof Gen.set> | ReturnType<typeof Gen.dict<number>>
}

const impossibleDistinctContainerCases: ImpossibleDistinctContainerCase[] = [
    { name: 'set with a constant element', create: () => Gen.set(Gen.just(1), 2, 2) },
    { name: 'dictionary with a constant key', create: () => Gen.dict(Gen.just('same'), Gen.just(1), 2, 2) },
]

const dictionaryCollisionCases = [
    { minSize: 2, keys: ['a', 'b'] },
    { minSize: 3, keys: ['a', 'b', 'c'] },
]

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
        const unicode = Gen.unicodeString(SIZES.fixedPair.min, SIZES.emptyToSmall.max)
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

            expectShrinkTreeValues(unicode.generate(seededRandom(seed + 1)), value => {
                return (
                    value.length >= SIZES.fixedPair.min &&
                    value.length <= SIZES.emptyToSmall.max &&
                    [...value].every(char => {
                        const code = char.codePointAt(0)!
                        return code >= DOMAINS.unicodeCode.min && code <= DOMAINS.unicodeCode.max
                    })
                )
            })

            expectShrinkTreeValues(arrays.generate(seededRandom(seed + 2)), values => {
                return (
                    values.length >= SIZES.fixedPair.min &&
                    values.length <= SIZES.emptyToSmall.max &&
                    values.every(value => value >= DOMAINS.narrowElement.min && value <= DOMAINS.narrowElement.max)
                )
            })

            expectShrinkTreeValues(dictionaries.generate(seededRandom(seed + 3)), dict => {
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

    it('Unicode supplementary characters preserve UTF-16 length bounds through every shrink', () => {
        const emoji = 0x1f600
        const cases = [
            { minSize: 1, maxSize: 3, codepoints: [emoji, 0x61] },
            { minSize: 2, maxSize: 4, codepoints: [emoji, emoji] },
            { minSize: 3, maxSize: 5, codepoints: [emoji, 0x61, emoji] },
        ]

        const property = new Property((testCase: (typeof cases)[number]) => {
            const root = shrinkableString(
                testCase.codepoints.map(codepoint => new Shrinkable(codepoint)),
                testCase.minSize,
                testCase.maxSize
            )
            expectShrinkTreeValues(
                root,
                value => value.length >= testCase.minSize && value.length <= testCase.maxSize
            )
        })

        property.matrix(cases)
    })

    it('Unicode generation completes an odd UTF-16 length with a BMP character', () => {
        const encodedEmoji = 0x1f600 - 0x800
        const codepoints = [encodedEmoji, 0x61]
        const random = {
            interval: () => 3,
            intInterval: () => codepoints.shift()!,
        } as unknown as Random

        const root = Gen.unicodeString(3, 3).generate(random)
        expect(root.value.length).toBe(3)
        expect([...root.value].map(char => char.codePointAt(0))).toEqual([0x1f600, 0x61])
        expectShrinkTreeValues(root, value => value.length === 3)
    })

    it('accepted characters, elements and keys do not use up the retry limit', () => {
        const size = MAX_DISTINCT_GENERATION_ATTEMPTS + 1

        const text = Gen.asciiString(size, size).generate(seededRandom(42))
        expect(text.value.length).toBe(size)

        const set = Gen.set(Gen.interval(1, 2 * size), size, size).generate(seededRandom(42))
        expect(set.value.size).toBe(size)

        const dictionary = Gen.dict(Gen.asciiString(4, 4), Gen.just(1), size, size).generate(seededRandom(42))
        expect(Object.keys(dictionary.value).length).toBe(size)
    })

    it('unique containers fill a large domain despite many duplicates', () => {
        const root = Gen.set(Gen.interval(1, 6000), 5000, 5000).generate(seededRandom(42))
        expect(root.value.size).toBe(5000)
    })

    it('unique containers reject impossible cardinalities instead of silently weakening their domain', () => {
        const property = new Property((testCase: ImpossibleDistinctContainerCase) => {
            expect(() => testCase.create().generate(new Random())).toThrow(GenerationError)
        })

        property.matrix(impossibleDistinctContainerCases)

        property
            .setConfig({ numRuns: RUNS.smoke })
            .forAll(Gen.elementOf(...impossibleDistinctContainerCases))
    })

    it('dictionary key shrinking never collapses a bounded dictionary below its minimum size', () => {
        const property = new Property((testCase: (typeof dictionaryCollisionCases)[number]) => {
            const pairShrinkables = testCase.keys.map((key, index) => {
                const shrinkableKey = index === 0
                    ? new Shrinkable(key)
                    : new Shrinkable(key, () => Stream.one(new Shrinkable(testCase.keys[0])))
                return [shrinkableKey, new Shrinkable(index)] as [Shrinkable<string>, Shrinkable<number>]
            })
            const root = shrinkableDictionary(pairShrinkables, testCase.minSize)
            expectShrinkTreeValues(root, value => Object.keys(value).length >= testCase.minSize)
        })

        property.matrix(dictionaryCollisionCases)

        property
            .setConfig({ numRuns: RUNS.smoke })
            .forAll(Gen.elementOf(...dictionaryCollisionCases))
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
