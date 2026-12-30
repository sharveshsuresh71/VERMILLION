// Outcome classes for external effects.
// UnknownOutcomeError: the request may have reached the target (timeout, network drop, 5xx). Never auto-retried.
// RejectedError: the target definitively refused (4xx). Safe to retry.
export class UnknownOutcomeError extends Error {
  constructor(message) { super(message); this.name = "UnknownOutcomeError"; this.code = "UNKNOWN_OUTCOME"; }
}
export class RejectedError extends Error {
  constructor(message) { super(message); this.name = "RejectedError"; this.code = "REJECTED"; }
}
