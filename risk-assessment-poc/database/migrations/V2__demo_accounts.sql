insert into app_user (username, display_name, market, role)
select account || '-' || lower(market), display_name || ' (' || market || ')', market, role
from (values ('NL'), ('UK'), ('GLOBAL')) as markets(market)
cross join (values
    ('requester', 'Product requester', 'business-group-requester'),
    ('manager', 'Business manager', 'business-group-manager'),
    ('compliance', 'Compliance reviewer', 'Compliance'),
    ('compliance2', 'Compliance colleague', 'Compliance'),
    ('privacy', 'Data Protection reviewer', 'Data Protection'),
    ('orm', 'ORM reviewer', 'ORM'),
    ('infosec', 'InfoSec reviewer', 'InfoSec'),
    ('itrisk', 'ITRisk reviewer', 'ITRisk'),
    ('nfr', 'NFR reviewer', 'NFR')
) as roles(account, display_name, role);
