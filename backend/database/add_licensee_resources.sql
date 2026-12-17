-- D-063 Ressources: the licensee Dropbox moved into Studio.
--
-- resource_sections: one level of admin-managed sections ("Fonds d'écran",
--   "Impression 3D"...), FR name + optional EN/ES (name_i18n), drag order.
-- resources: a file or a link, either
--   * GENERAL: section_id set, client_id NULL, products = comma list of
--     playground,go,spot (at least one), language NULL = every language;
--   * PRIVATE: client_id set, section_id NULL, products NULL (made for that
--     licensee alone, never cut while the account exists).
-- Files live in backend/storage/resources/ (no direct web access), served by
-- backend/api/resources.php after the access check.
-- content_updated_at drives the 30-day "Nouveau" badge (a replaced file counts).
-- Memory: project_licensee_resources_d063.
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does).
-- Idempotent: CREATE TABLE IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS resource_sections (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(190) NOT NULL,
    name_i18n JSON NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_resource_sections_order (sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS resources (
    id INT AUTO_INCREMENT PRIMARY KEY,
    section_id INT NULL,
    client_id INT NULL,
    kind VARCHAR(10) NOT NULL DEFAULT 'file',
    title VARCHAR(255) NOT NULL,
    description VARCHAR(500) NULL,
    url VARCHAR(2000) NULL,
    file_path VARCHAR(500) NULL,
    original_name VARCHAR(255) NULL,
    file_size BIGINT NOT NULL DEFAULT 0,
    mime_type VARCHAR(150) NULL,
    products VARCHAR(40) NULL,
    language VARCHAR(8) NULL,
    content_updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_resources_section (section_id),
    KEY idx_resources_client (client_id),
    CONSTRAINT fk_resources_section FOREIGN KEY (section_id) REFERENCES resource_sections(id) ON DELETE RESTRICT,
    CONSTRAINT fk_resources_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
