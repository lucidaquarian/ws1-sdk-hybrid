import AWSDK
import Foundation

/// Loads URLs for `WS1Core.loadURL`, letting the SDK answer authentication challenges
/// (integrated authentication, client certificates) before the system default handling.
final class WS1URLLoader: NSObject, URLSessionTaskDelegate {
    private lazy var session = URLSession(configuration: .default, delegate: self, delegateQueue: nil)

    /// Completes with the body as UTF-8 text (nil if it is not text), or an error for transport
    /// failures and HTTP status codes of 400 and above.
    func load(_ url: URL, completion: @escaping (Result<String?, WS1Error>) -> Void) {
        session.dataTask(with: url) { data, response, error in
            if let error = error {
                completion(.failure(WS1Error(.sdkError, error.localizedDescription)))
                return
            }
            if let http = response as? HTTPURLResponse, http.statusCode >= 400 {
                completion(.failure(WS1Error(.sdkError, "HTTP \(http.statusCode)")))
                return
            }
            completion(.success(data.flatMap { String(data: $0, encoding: .utf8) }))
        }.resume()
    }

    func urlSession(
        _ session: URLSession, task: URLSessionTask, didReceive challenge: URLAuthenticationChallenge,
        completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
    ) {
        let handled = AWController.clientInstance().handleChallengeForURLSession(
            challenge: challenge, completionHandler: completionHandler)
        if !handled {
            completionHandler(.performDefaultHandling, nil)
        }
    }
}
