-- D-048: pause a licensee's GO or SPOT licence (closure periods of a park,
-- not billed: no new game may start).
--
-- go_app_pauses - one row = one pause of one app for one licensee.
--   starts_on  first paused day (Europe/Paris calendar date, like daily codes)
--   ends_on    last paused day, inclusive; NULL = until someone resumes it
--              ("Mettre en pause maintenant" creates starts_on = today,
--              ends_on = NULL; "Reprendre" closes it at yesterday).
--   Scheduled pauses are rows with dates in the future: nothing has to run on
--   the day, go.php `load` compares today with the rows.
--
-- Admin-only (Studio, licensee page). Safe to run multiple times.
-- Run BEFORE deploying go.php (go.php tolerates the table's absence: no pause).

CREATE TABLE IF NOT EXISTS go_app_pauses (
    id INT NOT NULL AUTO_INCREMENT,
    client_id INT NOT NULL,
    app VARCHAR(8) NOT NULL,
    starts_on DATE NOT NULL,
    ends_on DATE NULL,
    note VARCHAR(255) NULL,
    created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(64) NULL,
    PRIMARY KEY (id),
    KEY idx_go_app_pauses_client_app (client_id, app, starts_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
