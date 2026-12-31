package org.brick.bookhaven.r13;

/** Allowlisted import failure phases only; no exception content enters the renderer. */
final class ProductImportDenial {
    private ProductImportDenial(){}
    static String operationDenial(String operation,Exception failure){
        if("catalogPickLocal".equals(operation)){
            if(failure instanceof ProductPickerMetadata.Failure)return "CATALOG_"+((ProductPickerMetadata.Failure)failure).phase.name();
            if(failure instanceof java.util.concurrent.TimeoutException)return "CATALOG_PICK_RESULT_TIMEOUT";
            return "CATALOG_PICK_DENIED";
        }
        if(("catalogStageLocal".equals(operation)||"catalogPickCover".equals(operation))&&failure instanceof ProductPickerAcquisition.Failure)return "CATALOG_"+((ProductPickerAcquisition.Failure)failure).phase.name();
        if("catalogStageLocal".equals(operation)){
            if(failure instanceof ProductCbrPreparer.Failure)
                return "CATALOG_"+((ProductCbrPreparer.Failure)failure).phase.name();
            return "CATALOG_STAGE_DENIED";
        }
        if("catalogImport".equals(operation))return "CATALOG_IMPORT_DENIED";
        return "CATALOG_DENIED";
    }
}
