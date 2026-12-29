package org.brick.bookhaven.r13;
public class FixtureConstraintsTest{
 public static void main(String[] args){
  if(!new FixtureConstraints("wifi").wifi()||!new FixtureConstraints("other").available()||new FixtureConstraints("offline").available()||new FixtureConstraints("low_space").bytes()!=0)throw new AssertionError();
  for(String bad:new String[]{null,"", "WIFI", "wifi:secret","production"})try{new FixtureConstraints(bad);throw new AssertionError("bad fixture mode accepted");}catch(IllegalArgumentException expected){}
  System.out.println("4 fixture modes + 5 denied arbitrary values PASS");
 }
}
