export const containerCounts = {
  containers: { select: { _count: { select: { objects: true } } } },
} as const;

export function withCounts<
  T extends { containers: { _count: { objects: number } }[] },
>({ containers, ...place }: T) {
  return {
    ...place,
    containerCount: containers.length,
    objectCount: containers.reduce((sum, c) => sum + c._count.objects, 0),
  };
}
