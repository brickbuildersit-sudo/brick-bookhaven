package org.brick.bookhaven.r13;

/** Allowlisted import failure phases only; no exception content enters the renderer. */
final class ProductImportDenial {
    private ProductImportDenial(){}
    static String operationDenial(String operation,Exception failure){
        if("catalogStageLocal".equals(operation)){
            if(failure instanceof ProductCbrPreparer.Failure)
                return "CATALOG_"+((ProductCbrPreparer.Failure)failure).phase.name();
            return "CATALOG_STAGE_DENIED";
        }
        if("catalogImport".equals(operation))return "CATALOG_IMPORT_DENIED";
        return "CATALOG_DENIED";
    }
}
