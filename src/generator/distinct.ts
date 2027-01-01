import { Generator } from '../Generator'
import { Random } from '../Random'
import { Shrinkable } from '../Shrinkable'
import { GenerationError } from '../util/error'

export const MAX_DISTINCT_GENERATION_ATTEMPTS = 1024

/** Generate exactly `targetSize` values with distinct identities or fail explicitly. */
export function generateDistinct<T, Identity>(
    rand: Random,
    generator: Generator<T>,
    targetSize: number,
    identity: (value: T) => Identity,
    description: string
): Array<Shrinkable<T>> {
    const values: Array<Shrinkable<T>> = []
    const identities = new Set<Identity>()
    let duplicates = 0

    while (values.length < targetSize && duplicates < MAX_DISTINCT_GENERATION_ATTEMPTS) {
        const candidate = generator.generate(rand)
        if (identities.has(identity(candidate.value))) {
            duplicates++
            continue
        }
        duplicates = 0
        identities.add(identity(candidate.value))
        values.push(candidate)
    }

    if (values.length !== targetSize) {
        throw new GenerationError(
            `could not generate ${targetSize} distinct ${description} after ${MAX_DISTINCT_GENERATION_ATTEMPTS} duplicates in a row; found ${values.length}`
        )
    }

    return values
}
