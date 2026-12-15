// jsdom lacks ResizeObserver, which affectUI's SegmentedControl uses to measure
// option widths. Provide a no-op stub so component tests can render it.
// Typed structurally because tests/ typecheck under the node project (no DOM lib).
const scope = globalThis as unknown as Record<string, unknown>

if (typeof scope.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  scope.ResizeObserver = ResizeObserverStub
}

// jsdom has no layout, so affectUI's Select calls a missing scrollIntoView when
// the active option changes.
const elementCtor = scope.Element as { prototype: { scrollIntoView?: () => void } } | undefined
if (elementCtor && typeof elementCtor.prototype.scrollIntoView !== 'function') {
  elementCtor.prototype.scrollIntoView = function scrollIntoView(): void {}
}
