# Agent Contracts

## Router Agent

Input: normalized transcript sentences.  
Output: assignments `{ text, card, reason, confidence }`.  
Invariant: preserve sentence text; do not translate or invent.

## Card Agents

Input: card-specific sentences.  
Output: schema-shaped card payload.  
Invariant: empty fields remain null / `not_provided`.

## Evidence Agent

Input: transcript sentences + card payloads.  
Output: evidence map per card/fact.  
Invariant: evidence quote must be copied from patient transcript.

## Verifier Agent

Input: transcript, sections, evidence.  
Output: warnings, unsupported facts, missing dimensions, retry recommendations.  
Invariant: verifier cannot add new chart facts directly.

## Retry Agent

Input: weak card, verifier feedback, original sentences.  
Output: retry instruction or updated card in future implementation.  
Invariant: retry scope is card-local.

## Follow-Up Agent

Input: transcript, current step, language.  
Output: zero or one optional prompt.  
Invariant: do no harm; never lead; never diagnose; never block.

## Cost/Audit Agent

Input: mode and call metadata.  
Output: cost estimate and audit summary.  
Invariant: estimates are visible but not billing truth.
