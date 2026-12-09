import AppKit
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

func drawMiniEvoIconPNG(size: Int, outputURL: URL) {
    let s = CGFloat(size)
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
        data: nil,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else { return }

    ctx.setAllowsAntialiasing(true)
    ctx.setShouldAntialias(true)

    // 1. Rounded macOS Squircle Background (Deep Obsidian & Copper Rim)
    let pad = s * 0.08
    let bgRect = CGRect(x: pad, y: pad, width: s - pad * 2, height: s - pad * 2)
    let corner = s * 0.22
    let bgPath = CGPath(roundedRect: bgRect, cornerWidth: corner, cornerHeight: corner, transform: nil)

    ctx.saveGState()
    ctx.addPath(bgPath)
    ctx.clip()

    let bgColors = [
        CGColor(red: 0.16, green: 0.17, blue: 0.20, alpha: 1.0),
        CGColor(red: 0.07, green: 0.08, blue: 0.10, alpha: 1.0)
    ] as CFArray
    if let grad = CGGradient(colorsSpace: colorSpace, colors: bgColors, locations: [0.0, 1.0]) {
        ctx.drawLinearGradient(grad, start: CGPoint(x: s / 2, y: s - pad), end: CGPoint(x: s / 2, y: pad), options: [])
    }

    ctx.setStrokeColor(CGColor(red: 0.85, green: 0.57, blue: 0.40, alpha: 0.65))
    ctx.setLineWidth(s * 0.016)
    ctx.addPath(bgPath)
    ctx.strokePath()
    ctx.restoreGState()

    // 2. Emerging Instax Mini Film Card from Side/Top
    let filmW = s * 0.38
    let filmH = s * 0.34
    let filmX = (s - filmW) / 2.0
    let filmY = s * 0.54
    let filmRect = CGRect(x: filmX, y: filmY, width: filmW, height: filmH)
    let filmPath = CGPath(roundedRect: filmRect, cornerWidth: s * 0.02, cornerHeight: s * 0.02, transform: nil)

    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.012), blur: s * 0.035, color: CGColor(red: 0, green: 0, blue: 0, alpha: 0.55))
    ctx.setFillColor(CGColor(red: 0.98, green: 0.97, blue: 0.95, alpha: 1.0))
    ctx.addPath(filmPath)
    ctx.fillPath()
    ctx.restoreGState()

    let innerPad = s * 0.028
    let photoRect = CGRect(
        x: filmX + innerPad,
        y: filmY + innerPad * 1.4,
        width: filmW - innerPad * 2,
        height: filmH - innerPad * 2.4
    )
    ctx.saveGState()
    ctx.addRect(photoRect)
    ctx.clip()
    let photoColors = [
        CGColor(red: 0.14, green: 0.20, blue: 0.35, alpha: 1.0),
        CGColor(red: 0.80, green: 0.42, blue: 0.28, alpha: 1.0),
        CGColor(red: 0.96, green: 0.74, blue: 0.48, alpha: 1.0)
    ] as CFArray
    if let pGrad = CGGradient(colorsSpace: colorSpace, colors: photoColors, locations: [0.0, 0.55, 1.0]) {
        ctx.drawLinearGradient(pGrad, start: CGPoint(x: photoRect.midX, y: photoRect.maxY), end: CGPoint(x: photoRect.midX, y: photoRect.minY), options: [])
    }
    ctx.restoreGState()

    // 3. Mini Evo Classic Rangefinder Camera Body (Leatherette + Brushed Rose-Copper Top Plate)
    let camW = s * 0.68
    let camH = s * 0.44
    let camX = (s - camW) / 2.0
    let camY = s * 0.15
    let camRect = CGRect(x: camX, y: camY, width: camW, height: camH)
    let camPath = CGPath(roundedRect: camRect, cornerWidth: s * 0.055, cornerHeight: s * 0.055, transform: nil)

    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.02), blur: s * 0.045, color: CGColor(red: 0, green: 0, blue: 0, alpha: 0.7))
    ctx.addPath(camPath)
    ctx.clip()

    // Obsidian leatherette lower body
    ctx.setFillColor(CGColor(red: 0.12, green: 0.13, blue: 0.16, alpha: 1.0))
    ctx.fill(camRect)

    // Brushed copper top plate & bottom trim
    let topPlateRect = CGRect(x: camX, y: camY + camH * 0.72, width: camW, height: camH * 0.28)
    let copperColors = [
        CGColor(red: 0.89, green: 0.61, blue: 0.43, alpha: 1.0),
        CGColor(red: 0.65, green: 0.39, blue: 0.24, alpha: 1.0)
    ] as CFArray
    if let cGrad = CGGradient(colorsSpace: colorSpace, colors: copperColors, locations: [0.0, 1.0]) {
        ctx.drawLinearGradient(cGrad, start: CGPoint(x: camX, y: topPlateRect.maxY), end: CGPoint(x: camX + camW, y: topPlateRect.minY), options: [])
    }
    let botTrim = CGRect(x: camX, y: camY, width: camW, height: camH * 0.08)
    ctx.setFillColor(CGColor(red: 0.76, green: 0.47, blue: 0.31, alpha: 1.0))
    ctx.fill(botTrim)

    // Optical viewfinder window on top plate
    let vfRect = CGRect(x: camX + camW * 0.10, y: camY + camH * 0.78, width: camW * 0.14, height: camH * 0.14)
    ctx.setFillColor(CGColor(red: 0.10, green: 0.12, blue: 0.15, alpha: 1.0))
    ctx.fill(vfRect)
    ctx.setStrokeColor(CGColor(red: 0.95, green: 0.85, blue: 0.76, alpha: 0.85))
    ctx.setLineWidth(s * 0.008)
    ctx.stroke(vfRect)
    ctx.restoreGState()

    // Silver Print Lever / Shutter Tab on Top Right
    let leverRect = CGRect(x: camX + camW * 0.72, y: camY + camH, width: camW * 0.16, height: s * 0.032)
    let leverPath = CGPath(roundedRect: leverRect, cornerWidth: s * 0.01, cornerHeight: s * 0.01, transform: nil)
    ctx.setFillColor(CGColor(red: 0.84, green: 0.86, blue: 0.89, alpha: 1.0))
    ctx.addPath(leverPath)
    ctx.fillPath()

    // 4. Center Knurled Silver & Multi-Coated Glass Lens Barrel
    let lensCenter = CGPoint(x: s * 0.53, y: camY + camH * 0.42)
    let outerR = s * 0.155
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -s * 0.01), blur: s * 0.025, color: CGColor(red: 0, green: 0, blue: 0, alpha: 0.6))
    ctx.setFillColor(CGColor(red: 0.82, green: 0.84, blue: 0.87, alpha: 1.0))
    ctx.fillEllipse(in: CGRect(x: lensCenter.x - outerR, y: lensCenter.y - outerR, width: outerR * 2, height: outerR * 2))
    ctx.restoreGState()

    let midR = s * 0.125
    ctx.setFillColor(CGColor(red: 0.11, green: 0.13, blue: 0.16, alpha: 1.0))
    ctx.fillEllipse(in: CGRect(x: lensCenter.x - midR, y: lensCenter.y - midR, width: midR * 2, height: midR * 2))
    ctx.setStrokeColor(CGColor(red: 0.85, green: 0.57, blue: 0.40, alpha: 0.9))
    ctx.setLineWidth(s * 0.01)
    ctx.strokeEllipse(in: CGRect(x: lensCenter.x - midR, y: lensCenter.y - midR, width: midR * 2, height: midR * 2))

    let glassR = s * 0.092
    let glassRect = CGRect(x: lensCenter.x - glassR, y: lensCenter.y - glassR, width: glassR * 2, height: glassR * 2)
    ctx.saveGState()
    ctx.addEllipse(in: glassRect)
    ctx.clip()
    let glassColors = [
        CGColor(red: 0.30, green: 0.48, blue: 0.64, alpha: 1.0),
        CGColor(red: 0.09, green: 0.14, blue: 0.22, alpha: 1.0),
        CGColor(red: 0.03, green: 0.04, blue: 0.07, alpha: 1.0)
    ] as CFArray
    if let gGrad = CGGradient(colorsSpace: colorSpace, colors: glassColors, locations: [0.0, 0.55, 1.0]) {
        ctx.drawRadialGradient(
            gGrad,
            startCenter: CGPoint(x: lensCenter.x - glassR * 0.25, y: lensCenter.y + glassR * 0.25),
            startRadius: 0,
            endCenter: lensCenter,
            endRadius: glassR * 1.1,
            options: []
        )
    }
    ctx.restoreGState()

    // Specular lens reflection
    let specR = s * 0.022
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.38))
    ctx.fillEllipse(in: CGRect(x: lensCenter.x - glassR * 0.48, y: lensCenter.y + glassR * 0.22, width: specR * 2, height: specR * 2))

    guard let cgImg = ctx.makeImage(),
          let dest = CGImageDestinationCreateWithURL(outputURL as CFURL, UTType.png.identifier as CFString, 1, nil) else {
        return
    }
    CGImageDestinationAddImage(dest, cgImg, nil)
    CGImageDestinationFinalize(dest)
}

let fm = FileManager.default
let iconsetURL = URL(fileURLWithPath: "Resources/AppIcon.iconset")
try? fm.removeItem(at: iconsetURL)
try fm.createDirectory(at: iconsetURL, withIntermediateDirectories: true)

let specs: [(Int, String)] = [
    (16, "icon_16x16.png"),
    (32, "icon_16x16@2x.png"),
    (32, "icon_32x32.png"),
    (64, "icon_32x32@2x.png"),
    (128, "icon_128x128.png"),
    (256, "icon_128x128@2x.png"),
    (256, "icon_256x256.png"),
    (512, "icon_256x256@2x.png"),
    (512, "icon_512x512.png"),
    (1024, "icon_512x512@2x.png")
]

for (px, name) in specs {
    drawMiniEvoIconPNG(size: px, outputURL: iconsetURL.appendingPathComponent(name))
}
print("Generated Mini Evo iconset in Resources/AppIcon.iconset")
