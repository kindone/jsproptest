import { Shrinkable } from '../Shrinkable'
import { shrinkElementWise } from './array'
import { binarySearchShrinkable } from './integer'

function utf16Width(codepoint: number): number {
    return codepoint >= 0x10000 ? 2 : 1
}

function utf16Length(codepoints: Array<Shrinkable<number>>): number {
    return codepoints.reduce((length, codepoint) => length + utf16Width(codepoint.value), 0)
}

/**
 * Creates a Shrinkable for strings based on an array of shrinkable Unicode code points.
 * Sizes are measured in JavaScript UTF-16 code units, matching `string.length`.
 *
 * @param codepoints An array of Shrinkable Unicode code points.
 * @param minSize The minimum allowed UTF-16 code-unit length.
 * @param maxSize The maximum allowed UTF-16 code-unit length.
 * @returns A Shrinkable string.
 */
export function shrinkableString(
    codepoints: Array<Shrinkable<number>>,
    minSize: number,
    maxSize: number = Number.MAX_SAFE_INTEGER
): Shrinkable<string> {
    const size = utf16Length(codepoints)
    if (size < minSize || size > maxSize) throw new Error('string root is outside the declared UTF-16 length range')

    const isWithinBounds = (value: Array<Shrinkable<number>>) => {
        const length = utf16Length(value)
        return length >= minSize && length <= maxSize
    }

    const rangeShrinkable = binarySearchShrinkable(size - minSize).map(offset => offset + minSize)
    let shrinkableArr = rangeShrinkable
        .map(targetSize => {
            let currentSize = 0
            let end = 0
            while (end < codepoints.length) {
                const nextSize = currentSize + utf16Width(codepoints[end].value)
                if (nextSize > targetSize) break
                currentSize = nextSize
                end++
            }
            return codepoints.slice(0, end)
        })
        .filter(isWithinBounds)

    shrinkableArr = shrinkableArr.andThen(parent => shrinkElementWise(parent, 0, 0)).filter(isWithinBounds)
    return shrinkableArr.map(theArr => String.fromCodePoint(...theArr.map(shr => shr.value)))
}
