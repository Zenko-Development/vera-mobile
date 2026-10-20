import AppKit

let fileManager = FileManager.default
let projectRoot = URL(fileURLWithPath: fileManager.currentDirectoryPath)
let sourceURL = projectRoot
  .deletingLastPathComponent()
  .appendingPathComponent("vera-web/src/shared/assets/icons/logo-icon.svg")
let svgSource = try String(contentsOf: sourceURL, encoding: .utf8)
let visibleSvg = svgSource.replacingOccurrences(of: "fill=\"none\"", with: "fill=\"#121212\"")
guard let mark = NSImage(data: Data(visibleSvg.utf8)) else {
  throw NSError(domain: "VeraAssets", code: 3)
}

let cyan = NSColor(calibratedRed: 51 / 255, green: 187 / 255, blue: 1, alpha: 1)

func render(size: Int, background: NSColor?, markScale: CGFloat, destination: String) throws {
  guard let bitmap = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: size,
    pixelsHigh: size,
    bitsPerSample: 8,
    samplesPerPixel: 4,
    hasAlpha: true,
    isPlanar: false,
    colorSpaceName: .deviceRGB,
    bytesPerRow: 0,
    bitsPerPixel: 0
  ), let context = NSGraphicsContext(bitmapImageRep: bitmap) else {
    throw NSError(domain: "VeraAssets", code: 1)
  }
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = context
  context.imageInterpolation = .high
  if let background {
    background.setFill()
    NSBezierPath(rect: NSRect(x: 0, y: 0, width: size, height: size)).fill()
  } else {
    NSColor.clear.setFill()
    NSBezierPath(rect: NSRect(x: 0, y: 0, width: size, height: size)).fill()
  }
  let markSize = CGFloat(size) * markScale
  let origin = (CGFloat(size) - markSize) / 2
  mark.draw(
    in: NSRect(x: origin, y: origin, width: markSize, height: markSize),
    from: NSRect(origin: .zero, size: mark.size),
    operation: .sourceOver,
    fraction: 1
  )
  context.flushGraphics()
  NSGraphicsContext.restoreGraphicsState()

  guard let png = bitmap.representation(using: .png, properties: [:]) else {
    throw NSError(domain: "VeraAssets", code: 2)
  }

  try png.write(to: projectRoot.appendingPathComponent(destination))
}

try render(size: 1024, background: cyan, markScale: 0.56, destination: "assets/images/icon.png")
try render(size: 1024, background: nil, markScale: 0.50, destination: "assets/images/android-icon-foreground.png")
try render(size: 432, background: nil, markScale: 0.58, destination: "assets/images/android-icon-monochrome.png")
try render(size: 512, background: cyan, markScale: 0.62, destination: "assets/images/splash-icon.png")
try render(size: 64, background: cyan, markScale: 0.62, destination: "assets/images/favicon.png")

print("Generated Vera icon, Android foreground, monochrome icon, splash mark, and favicon.")
