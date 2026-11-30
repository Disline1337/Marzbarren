"""add host tls ech and cert pinning

Revision ID: f6a7b8c9d0e1
Revises: e5f607a8b9c0
Create Date: 2026-11-30 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "f6a7b8c9d0e1"
down_revision = "e5f607a8b9c0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("hosts") as batch_op:
        batch_op.add_column(sa.Column("ech_config_list", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("pinned_peer_cert_sha256", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("hosts") as batch_op:
        batch_op.drop_column("pinned_peer_cert_sha256")
        batch_op.drop_column("ech_config_list")
