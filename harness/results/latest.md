# Sentinel scenario results

Status: **not run**  
Mode: `local`  
Scenarios detected: **0/9**  
Baseline events: **0**  
False-positive baseline incidents: **0** (target: 0)

The results measure Sentinel against scenarios we wrote, not real-world detection accuracy.

| Scenario | Result | Rules expected | Rules fired | Severity expected/got | Time to incident (ms) |
|---|---|---|---|---|---:|
| 20 failed logins, one IP | not run | S1, W1 | — | MEDIUM / — | — |
| credential stuffing, 8 identifiers | not run | S1, W1, W2 | — | HIGH / — | — |
| account takeover and password change | not run | S1, W1, W3, W4, S5, W5 | — | CRITICAL / — | — |
| takeover, role change, user export | not run | S1, W1, W3, W4, S5, W5, S6, W6, S8, W7 | — | CRITICAL / — | — |
| order enumeration | not run | S4, W9 | — | MEDIUM / — | — |
| client total below server total | not run | S9 | — | MEDIUM / — | — |
| seller attempts another seller delivery | not run | S4 | — | none / — | — |
| single admin user export | not run | S8 | — | none / — | — |
| COD after anomalous login | not run | W8 | — | CRITICAL / — | — |

Run reason: Docker Compose could not access the Docker Desktop Linux engine named pipe (permission denied). The stack did not start and no scenario traffic was sent.
