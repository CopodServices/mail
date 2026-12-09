//! Sign-in throttling: after a few failures in a window, a username (and,
//! separately, a client address) is refused until the window passes.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Failures allowed per key inside one window.
pub const MAX_FAILURES: u32 = 5;
pub const WINDOW: Duration = Duration::from_secs(60);
/// Beyond this many tracked keys, expired windows are dropped on the next write.
const PRUNE_AT: usize = 10_000;

#[derive(Debug)]
struct Window {
    started: Instant,
    failures: u32,
}

#[derive(Debug)]
pub struct LoginThrottle {
    windows: Mutex<HashMap<String, Window>>,
    max_failures: u32,
    window: Duration,
}

impl Default for LoginThrottle {
    fn default() -> Self {
        Self::new(MAX_FAILURES, WINDOW)
    }
}

impl LoginThrottle {
    pub fn new(max_failures: u32, window: Duration) -> Self {
        Self {
            windows: Mutex::new(HashMap::new()),
            max_failures,
            window,
        }
    }

    /// Err(seconds to wait) when any key has used up its failures.
    pub fn check(&self, keys: &[String]) -> Result<(), u64> {
        let windows = self.windows.lock().unwrap_or_else(|err| err.into_inner());
        let now = Instant::now();
        let mut wait = None::<Duration>;
        for key in keys {
            if let Some(entry) = windows.get(key) {
                let elapsed = now.duration_since(entry.started);
                if elapsed < self.window && entry.failures >= self.max_failures {
                    let remaining = self.window - elapsed;
                    wait = Some(wait.map_or(remaining, |current| current.max(remaining)));
                }
            }
        }
        match wait {
            Some(remaining) => Err(remaining.as_secs().max(1)),
            None => Ok(()),
        }
    }

    pub fn fail(&self, keys: &[String]) {
        let mut windows = self.windows.lock().unwrap_or_else(|err| err.into_inner());
        let now = Instant::now();
        if windows.len() >= PRUNE_AT {
            let window = self.window;
            windows.retain(|_, entry| now.duration_since(entry.started) < window);
        }
        for key in keys {
            let entry = windows.entry(key.clone()).or_insert(Window {
                started: now,
                failures: 0,
            });
            if now.duration_since(entry.started) >= self.window {
                entry.started = now;
                entry.failures = 0;
            }
            entry.failures += 1;
        }
    }

    /// Forgets a username's failures after it signs in. The address keeps its
    /// count, so one good account cannot reset a guessing run on others.
    pub fn clear(&self, key: &str) {
        let mut windows = self.windows.lock().unwrap_or_else(|err| err.into_inner());
        windows.remove(key);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locks_a_key_after_the_allowed_failures() {
        let throttle = LoginThrottle::new(3, Duration::from_secs(60));
        let keys = vec!["user:root".to_string(), "ip:10.0.0.1".to_string()];
        for _ in 0..2 {
            throttle.fail(&keys);
            assert!(throttle.check(&keys).is_ok());
        }
        throttle.fail(&keys);
        let wait = throttle.check(&keys).unwrap_err();
        assert!((1..=60).contains(&wait));

        // Another user from another address is unaffected.
        assert!(
            throttle
                .check(&["user:other".to_string(), "ip:10.0.0.2".to_string()])
                .is_ok()
        );

        // Clearing the user leaves the address locked.
        throttle.clear("user:root");
        assert!(throttle.check(&["user:root".to_string()]).is_ok());
        assert!(throttle.check(&["ip:10.0.0.1".to_string()]).is_err());
    }

    #[test]
    fn a_window_expires() {
        let throttle = LoginThrottle::new(1, Duration::from_millis(20));
        let keys = vec!["user:root".to_string()];
        throttle.fail(&keys);
        assert!(throttle.check(&keys).is_err());
        std::thread::sleep(Duration::from_millis(30));
        assert!(throttle.check(&keys).is_ok());
    }
}
