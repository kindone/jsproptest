/**
 * Contract: selected public generator shrink trees should keep stable, useful
 * root and direct-child shapes. These are compatibility fixtures, not a full
 * proof of every shrink topology.
 *
 * Scope: this file covers exact direct-child structure for integer, tuple,
 * string-length, and array shrink trees generated from named replay fixtures.
 *
 * Helpers: fixed seed strings are part of each compatibility fixture. They are
 * not used as ordinary exploration seeds.
 */

import { Gen, Random, type Shrinkable } from '../src'
import { directShrinkChildren, directShrinkValues } from './helpers'

const COMPATIBILITY_SEEDS = {
    integerShape: '1',
    tupleShape: '1',
    stringLengthShape: '2',
    arrayShape: '3',
}

function childValues<T>(shrinkable: Shrinkable<T>): T[] {
    return directShrinkValues(shrinkable)
}

describe('generator shrink-tree compatibility', () => {
    it('integer interval shrink trees keep binary-search direct-child ordering', () => {
        const root = Gen.interval(0, 10).generate(new Random(COMPATIBILITY_SEEDS.integerShape))

        expect(root.value).toBe(9)
        expect(childValues(root)).toEqual([0, 4, 6, 7, 8])
        expect(childValues(directShrinkChildren(root)[1])).toEqual([2, 3])
    })

    it('tuple shrink trees shrink earlier positions before later positions', () => {
        const root = Gen.tuple(Gen.interval(5, 10), Gen.interval(5, 10)).generate(
            new Random(COMPATIBILITY_SEEDS.tupleShape)
        )

        expect(root.value).toEqual([10, 7])
        expect(childValues(root)).toEqual([
            [5, 7],
            [7, 7],
            [8, 7],
            [9, 7],
            [10, 5],
            [10, 6],
        ])
        expect(childValues(directShrinkChildren(root)[0])).toEqual([
            [5, 5],
            [5, 6],
        ])
    })

    it('string shrink trees preserve the prefix-length shrink shape for multi-character roots', () => {
        const root = Gen.printableAsciiString(1, 3).generate(new Random(COMPATIBILITY_SEEDS.stringLengthShape))

        expect(root.value).toBe('RI%')
        expect(childValues(root)).toEqual(['R', 'RI'])
    })

    it('array shrink trees keep membership and element shrink axes reachable from the root', () => {
        const root = Gen.array(Gen.interval(2, 4), 2, 3).generate(new Random(COMPATIBILITY_SEEDS.arrayShape))

        expect(root.value).toEqual([2, 3, 4])
        expect(childValues(root)).toEqual([
            [2, 3],
            [2, 4],
            [3, 4],
            [2, 2, 2],
            [2, 3, 3],
        ])
        expect(childValues(directShrinkChildren(root)[1])).toEqual([[2, 2], [2, 3]])
    })
})
