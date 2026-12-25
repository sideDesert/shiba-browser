export function observeSize(callback: ResizeObserverCallback, ...elements: (Element | null)[]) {
  const observer = new ResizeObserver(callback)
  for (const element of elements) if (element) observer.observe(element)
  return () => observer.disconnect()
}
