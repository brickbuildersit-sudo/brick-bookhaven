package org.brick.bookhaven.r13;
public final class ProductNavigationEpochTest{
 private static void ok(boolean v){if(!v)throw new AssertionError();}
 private static void deny(String p,String m,String b){try{ProductCatalogMode.required(p,m,b);throw new AssertionError();}catch(IllegalStateException good){}}
 public static void main(String[] args){String official=ProductCatalogMode.OFFICIAL,candidate=ProductCatalogMode.CANDIDATE,marker=ProductCatalogMode.MARKER;
 ok(!ProductCatalogMode.required(official,null,null));ok(!ProductCatalogMode.required(candidate,null,null));ok(ProductCatalogMode.required(candidate,marker,candidate));deny(official,marker,official);deny(candidate,marker,official);deny(candidate,null,candidate);deny(candidate,"other",candidate);
 String url="https://appassets.androidplatform.net/prototype/index.html?updateNav=qa&catalogOwner=native-v1";ProductNavigationEpoch n=new ProductNavigationEpoch(url);ok(!n.trusted(url));ok(n.start(url)==ProductNavigationEpoch.Start.FIRST);ok(n.trusted(url));ok(!n.allows(url.replace("&catalogOwner=native-v1","")));ok(n.start(url)==ProductNavigationEpoch.Start.RELOAD);ok(!n.trusted(url)&&!n.allows(url));ProductNavigationEpoch fresh=new ProductNavigationEpoch(url.replace("qa","qb"));ok(fresh.start(url)==ProductNavigationEpoch.Start.DENIED);ok(!fresh.trusted(url));System.out.println("PASS candidate activation and exact document lifecycle, no alternate route or reused epoch");}
}
