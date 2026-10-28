
import Foundation
import CoreGraphics
import ApplicationServices
import IOKit.hid
import AVFoundation
let mode = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "probe"
let req = mode == "request"
func out(_ k: String, _ v: Any) { print("\(k)=\(v)"); fflush(stdout) }
out("screen_preflight", CGPreflightScreenCaptureAccess())
if req && !CGPreflightScreenCaptureAccess() { out("screen_request", CGRequestScreenCaptureAccess()) }
let opts = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: req] as CFDictionary
out("ax_trusted", AXIsProcessTrustedWithOptions(opts))
func hid(_ t: IOHIDRequestType) -> String { switch IOHIDCheckAccess(t) { case kIOHIDAccessTypeGranted: return "granted"; case kIOHIDAccessTypeDenied: return "denied"; default: return "unknown" } }
out("input_listen", hid(kIOHIDRequestTypeListenEvent))
if req && hid(kIOHIDRequestTypeListenEvent) != "granted" { out("input_listen_request", IOHIDRequestAccess(kIOHIDRequestTypeListenEvent)) }
out("post_event_preflight", CGPreflightPostEventAccess())
if req && !CGPreflightPostEventAccess() { out("post_event_request", CGRequestPostEventAccess()) }
func av(_ m: AVMediaType) -> String { switch AVCaptureDevice.authorizationStatus(for: m) { case .authorized: return "authorized"; case .denied: return "denied"; case .restricted: return "restricted"; case .notDetermined: return "notDetermined"; @unknown default: return "?" } }
out("mic", av(.audio)); out("camera", av(.video))
if req {
  let g = DispatchGroup()
  for m in [AVMediaType.audio, .video] where AVCaptureDevice.authorizationStatus(for: m) == .notDetermined {
    g.enter(); AVCaptureDevice.requestAccess(for: m) { ok in out("request_\(m.rawValue)", ok); g.leave() }
  }
  _ = g.wait(timeout: .now() + 3)
}
