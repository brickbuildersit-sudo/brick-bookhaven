package lab.bookhaven.logical;
/** Export exact native SQL (no reimplementation) for independent SQLite negative harness. */
public final class CbrOwnerSqlDump {
    public static void main(String[] args){for(String s:NormalizedSchema.DDL)System.out.println(NormalizedSchema.cbrPack(s));System.out.println(NormalizedSchema.cbrReceipts());System.out.println(NormalizedStateStore.REMOVAL_DDL);System.out.println(NormalizedStateStore.RESTORE_DDL);System.out.println(NormalizedStateStore.CBR_OWNER_SQL);}
}
