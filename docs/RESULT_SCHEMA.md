# Benchmark artifact formats

Report schema 2 contains an immutable UUID, generation timestamp, profile, methodology revision, requested package version, installed versions, runner metadata, sample settings, and workload results. New methodology 6 runs add measured suite duration, runtime flags, execution order, cooldown, and optional selected-case marker. Suite duration starts after dependency resolution and includes workload orchestration but excludes writing the report files. Archived schema 2 reports keep their original field sets.

A measured workload has one sample object per configured iteration and a distribution for every metric present across all samples. Values are finite numbers. Elapsed time is milliseconds. Throughput is operations per second, computed as completed operations times 1000 divided by elapsed milliseconds. Memory and package sizes use bytes. Error rates and event-loop utilization use fractions. Normalized CPU fields already use percentage points. Confidence intervals and unavailable values are omitted. CSV records include raw values and units.

Population variance divides by sample count. CV divides standard deviation by the mean for nonnegative observations with a positive mean. The runner marks workload failures and retains completed samples in the diagnostic report. Skipped and unsupported rows require reasons and carry no measurements. The production build validates archive identity, sample math, aggregates and indexes.

Manifest schema 1 records each deployed benchmark artifact's relative path, byte length and SHA-256 digest. The build computes it from the archived bytes. The manifest detects byte differences against a trusted earlier copy. It is unsigned. Use the run UUID and digest together to identify evidence. Existing history, archive, and latest JSON are copied without modification.

