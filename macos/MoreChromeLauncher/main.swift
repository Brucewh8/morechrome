import Cocoa
import WebKit
import Darwin

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, NSWindowDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var backendProcess: Process?
    private var mcpProcess: Process?
    private var statusItem: NSStatusItem?
    private let appURL = URL(string: "http://127.0.0.1:3001")!
    private let profileStatusURL = URL(string: "http://127.0.0.1:3001/api/profiles")!
    private let shutdownCheckTimeout: TimeInterval = 2.0

    private struct ProfileRuntime: Decodable {
        let name: String
        let status: String
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        configureMainMenu()
        configureStatusItem()
        createWindow()

        do {
            try startBackend()
            try startMCP()
            waitForBackendAndLoadUI(remainingAttempts: 40)
        } catch {
            showFatalError(message: "Failed to start app services. \(error.localizedDescription)")
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return false
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag {
            openMainWindow(sender)
        }
        return true
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        switch canTerminateApplication() {
        case .allow:
            return .terminateNow
        case .blocked(let runningProfiles):
            showTerminationBlockedAlert(runningProfiles: runningProfiles)
            return .terminateCancel
        case .unableToVerify(let message):
            showTerminationVerificationFailedAlert(message: message)
            return .terminateCancel
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        stopMCP()
        stopBackend()
    }

    private func createWindow() {
        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1280, height: 840),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.center()
        window.title = "MoreChrome"
        window.delegate = self

        let config = WKWebViewConfiguration()
        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.autoresizingMask = [.width, .height]

        let contentView = NSView(frame: window.contentView?.bounds ?? .zero)
        contentView.autoresizingMask = [.width, .height]
        webView.frame = contentView.bounds
        contentView.addSubview(webView)

        window.contentView = contentView
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(webView)
        NSApp.activate(ignoringOtherApps: true)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        sender.orderOut(nil)
        return false
    }

    private func configureMainMenu() {
        let mainMenu = NSMenu()

        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu()
        let openItem = NSMenuItem(title: "Open MoreChrome", action: #selector(openMainWindow(_:)), keyEquivalent: "")
        openItem.target = self
        appMenu.addItem(openItem)
        appMenu.addItem(NSMenuItem.separator())

        let quitItem = NSMenuItem(title: "Quit MoreChrome", action: #selector(requestAppTermination(_:)), keyEquivalent: "q")
        quitItem.target = self
        appMenu.addItem(quitItem)
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)

        let editMenuItem = NSMenuItem(title: "Edit", action: nil, keyEquivalent: "")
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu
        mainMenu.addItem(editMenuItem)

        NSApp.mainMenu = mainMenu
    }

    private func configureStatusItem() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        if let button = item.button {
            button.image = loadMenuBarIcon()
            button.imagePosition = .imageOnly
            button.imageScaling = .scaleProportionallyDown
            button.toolTip = "MoreChrome"
        }

        let menu = NSMenu()
        let openItem = NSMenuItem(title: "Open MoreChrome", action: #selector(openMainWindow(_:)), keyEquivalent: "")
        openItem.target = self
        menu.addItem(openItem)

        let quitItem = NSMenuItem(title: "Quit", action: #selector(requestAppTermination(_:)), keyEquivalent: "")
        quitItem.target = self
        menu.addItem(quitItem)

        item.menu = menu
        statusItem = item
    }

    private func loadMenuBarIcon() -> NSImage? {
        guard let resourceURL = Bundle.main.resourceURL else {
            return NSImage(systemSymbolName: "circle.grid.2x2.fill", accessibilityDescription: "MoreChrome")
        }

        let iconURL = resourceURL.appendingPathComponent("MoreChrome.icns")
        guard let image = NSImage(contentsOf: iconURL) else {
            return NSImage(systemSymbolName: "circle.grid.2x2.fill", accessibilityDescription: "MoreChrome")
        }

        image.isTemplate = false
        image.size = NSSize(width: 18, height: 18)
        return image
    }

    @objc
    private func openMainWindow(_ sender: Any?) {
        guard let window else { return }
        if window.isMiniaturized {
            window.deminiaturize(nil)
        }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc
    private func requestAppTermination(_ sender: Any?) {
        NSApp.terminate(sender)
    }

    private func startBackend() throws {
        let backendDir = try resourceURL(named: "backend")
        let frontendDistDir = try resourceURL(named: "frontend_dist")
        let serverScript = backendDir.appendingPathComponent("server.js")
        let nodePath = try resolveNodeBinaryPath()

        let process = Process()
        process.executableURL = URL(fileURLWithPath: nodePath)
        process.arguments = [serverScript.path]
        process.currentDirectoryURL = backendDir

        var env = ProcessInfo.processInfo.environment
        env["PORT"] = "3001"
        env["MORECHROME_FRONTEND_DIST"] = frontendDistDir.path
        env["MORECHROME_ALLOWED_ORIGINS"] = "http://127.0.0.1:3001,http://localhost:3001,http://127.0.0.1:4479,http://localhost:4479"
        process.environment = env

        let stdoutPipe = Pipe()
        process.standardOutput = stdoutPipe
        process.standardError = stdoutPipe

        stdoutPipe.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            guard !data.isEmpty else { return }
            if let text = String(data: data, encoding: .utf8) {
                print("[backend] \(text.trimmingCharacters(in: .whitespacesAndNewlines))")
            }
        }

        try process.run()
        backendProcess = process
    }

    private func stopBackend() {
        guard let process = backendProcess else { return }

        if process.isRunning {
            process.terminate()
            Thread.sleep(forTimeInterval: 0.8)
        }

        if process.isRunning {
            kill(process.processIdentifier, SIGKILL)
        }

        backendProcess = nil
    }

    private func startMCP() throws {
        let backendDir = try resourceURL(named: "backend")
        let mcpScript = backendDir.appendingPathComponent("mcp/server.js")
        let nodePath = try resolveNodeBinaryPath()

        guard FileManager.default.fileExists(atPath: mcpScript.path) else {
            throw NSError(
                domain: "MoreChromeLauncher",
                code: 13,
                userInfo: [NSLocalizedDescriptionKey: "Missing MCP script: \(mcpScript.path)"]
            )
        }

        let process = Process()
        process.executableURL = URL(fileURLWithPath: nodePath)
        process.arguments = [mcpScript.path]
        process.currentDirectoryURL = backendDir

        var env = ProcessInfo.processInfo.environment
        env["MORECHROME_API_BASE"] = "http://127.0.0.1:3001/api"
        env["MORECHROME_MCP_HOST"] = "127.0.0.1"
        env["MORECHROME_MCP_PORT"] = env["MORECHROME_MCP_PORT"] ?? "39200"
        process.environment = env

        let stdoutPipe = Pipe()
        process.standardOutput = stdoutPipe
        process.standardError = stdoutPipe

        stdoutPipe.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            guard !data.isEmpty else { return }
            if let text = String(data: data, encoding: .utf8) {
                print("[mcp] \(text.trimmingCharacters(in: .whitespacesAndNewlines))")
            }
        }

        try process.run()
        mcpProcess = process
    }

    private func stopMCP() {
        guard let process = mcpProcess else { return }

        if process.isRunning {
            process.terminate()
            Thread.sleep(forTimeInterval: 0.8)
        }

        if process.isRunning {
            kill(process.processIdentifier, SIGKILL)
        }

        mcpProcess = nil
    }

    private func waitForBackendAndLoadUI(remainingAttempts: Int) {
        guard remainingAttempts > 0 else {
            showFatalError(message: "Backend started but the UI endpoint did not become ready in time.")
            return
        }

        var request = URLRequest(url: appURL.appendingPathComponent("api/settings"))
        request.timeoutInterval = 1.0

        URLSession.shared.dataTask(with: request) { [weak self] _, response, error in
            guard let self else { return }
            if let http = response as? HTTPURLResponse, (200...499).contains(http.statusCode), error == nil {
                DispatchQueue.main.async {
                    self.webView.load(URLRequest(url: self.appURL))
                    self.window.makeFirstResponder(self.webView)
                }
                return
            }

            DispatchQueue.global().asyncAfter(deadline: .now() + 0.35) {
                self.waitForBackendAndLoadUI(remainingAttempts: remainingAttempts - 1)
            }
        }.resume()
    }

    private func showFatalError(message: String) {
        DispatchQueue.main.async {
            let alert = NSAlert()
            alert.alertStyle = .critical
            alert.messageText = "MoreChrome failed to start"
            alert.informativeText = message + "\n\nPlease ensure Node.js is installed and dependencies are available in the app bundle."
            alert.addButton(withTitle: "Quit")
            alert.runModal()
            NSApp.terminate(nil)
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        window.makeFirstResponder(webView)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = NSAlert()
        alert.alertStyle = .informational
        alert.messageText = "MoreChrome"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.beginSheetModal(for: window) { _ in
            completionHandler()
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "MoreChrome"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { response in
            completionHandler(response == .alertFirstButtonReturn)
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (String?) -> Void
    ) {
        let alert = NSAlert()
        alert.alertStyle = .informational
        alert.messageText = "MoreChrome"
        alert.informativeText = prompt
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")

        let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        input.stringValue = defaultText ?? ""
        alert.accessoryView = input

        alert.beginSheetModal(for: window) { response in
            completionHandler(response == .alertFirstButtonReturn ? input.stringValue : nil)
        }
    }

    private enum TerminationCheckResult {
        case allow
        case blocked(runningProfiles: [String])
        case unableToVerify(message: String)
    }

    private func canTerminateApplication() -> TerminationCheckResult {
        if backendProcess?.isRunning != true {
            return .allow
        }

        var request = URLRequest(url: profileStatusURL)
        request.timeoutInterval = shutdownCheckTimeout

        let semaphore = DispatchSemaphore(value: 0)
        var result: TerminationCheckResult = .unableToVerify(message: "Unable to verify profile status.")

        URLSession.shared.dataTask(with: request) { data, response, error in
            defer { semaphore.signal() }

            if let error {
                result = .unableToVerify(message: error.localizedDescription)
                return
            }

            guard let http = response as? HTTPURLResponse else {
                result = .unableToVerify(message: "No response received from local service.")
                return
            }

            guard (200...299).contains(http.statusCode) else {
                result = .unableToVerify(message: "Local service returned status code \(http.statusCode).")
                return
            }

            guard let data else {
                result = .unableToVerify(message: "Local service returned empty data.")
                return
            }

            do {
                let profiles = try JSONDecoder().decode([ProfileRuntime].self, from: data)
                let runningProfiles = profiles
                    .filter { $0.status.caseInsensitiveCompare("stopped") != .orderedSame }
                    .map(\.name)

                result = runningProfiles.isEmpty ? .allow : .blocked(runningProfiles: runningProfiles)
            } catch {
                result = .unableToVerify(message: "Failed to parse profile status: \(error.localizedDescription)")
            }
        }.resume()

        if semaphore.wait(timeout: .now() + shutdownCheckTimeout + 0.2) == .timedOut {
            return .unableToVerify(message: "Timed out while checking profile status.")
        }

        return result
    }

    private func showTerminationBlockedAlert(runningProfiles: [String]) {
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "Cannot quit MoreChrome yet"
        if runningProfiles.isEmpty {
            alert.informativeText = "Some profile processes are still running. Stop all profiles before quitting MoreChrome."
        } else {
            let joinedNames = runningProfiles.joined(separator: ", ")
            alert.informativeText = "The following profiles are still running: \(joinedNames)\n\nStop all profiles before quitting MoreChrome."
        }
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }

    private func showTerminationVerificationFailedAlert(message: String) {
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "Unable to quit MoreChrome"
        alert.informativeText = "Profile status could not be verified, so the app was kept running.\n\n\(message)"
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }

    private func resourceURL(named name: String) throws -> URL {
        guard let base = Bundle.main.resourceURL else {
            throw NSError(domain: "MoreChromeLauncher", code: 10, userInfo: [NSLocalizedDescriptionKey: "Unable to locate app resources directory"]) }
        let url = base.appendingPathComponent(name, isDirectory: true)

        guard FileManager.default.fileExists(atPath: url.path) else {
            throw NSError(domain: "MoreChromeLauncher", code: 11, userInfo: [NSLocalizedDescriptionKey: "Missing bundled resource: \(name)"])
        }

        return url
    }

    private func resolveNodeBinaryPath() throws -> String {
        if let resourceRoot = Bundle.main.resourceURL {
            let bundledNode = resourceRoot.appendingPathComponent("node/bin/node").path
            if FileManager.default.isExecutableFile(atPath: bundledNode) {
                return bundledNode
            }
        }

        let candidatePaths = [
            "/opt/homebrew/bin/node",
            "/usr/local/bin/node",
            "/usr/bin/node"
        ]

        for path in candidatePaths where FileManager.default.isExecutableFile(atPath: path) {
            return path
        }

        let homePath = FileManager.default.homeDirectoryForCurrentUser.path
        let nvmVersionsPath = NSString(string: "\(homePath)/.nvm/versions/node").expandingTildeInPath
        if let versionDirs = try? FileManager.default.contentsOfDirectory(
            atPath: nvmVersionsPath
        ) {
            let sortedVersionDirs = versionDirs.sorted {
                $0.localizedStandardCompare($1) == .orderedAscending
            }
            for versionDir in sortedVersionDirs.reversed() {
                let nvmNode = "\(nvmVersionsPath)/\(versionDir)/bin/node"
                if FileManager.default.isExecutableFile(atPath: nvmNode) {
                    return nvmNode
                }
            }
        }

        let envPath = ProcessInfo.processInfo.environment["PATH"] ?? ""
        for part in envPath.split(separator: ":").map(String.init) {
            let nodePath = "\(part)/node"
            if FileManager.default.isExecutableFile(atPath: nodePath) {
                return nodePath
            }
        }

        throw NSError(
            domain: "MoreChromeLauncher",
            code: 12,
            userInfo: [NSLocalizedDescriptionKey: "Node.js binary not found. Checked bundled node, Homebrew paths, nvm, and PATH."]
        )
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
