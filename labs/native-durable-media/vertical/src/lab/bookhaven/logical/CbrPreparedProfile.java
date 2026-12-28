package lab.bookhaven.logical;
/** Exact original synthetic high4 profile; no renderer-controlled values. */
final class CbrPreparedProfile {
    static final String PACK_SHA="8a7f134ec0b46fe08f2c9825880f444bc77d5a743d7e71bc8326ab7b4f877199",
        INDEX_SHA="a60ab97bab82f19d304a66e2dfb5d0f5c266da5bd132dc9652fa8e140df7084b";
    static final long PACK_SIZE=77116924;
    private CbrPreparedProfile(){}
    static boolean exact(CbrPack.Built built){return PACK_SHA.equals(built.packSha)&&INDEX_SHA.equals(built.index.digest)&&PACK_SIZE==built.index.packSize;}
}
