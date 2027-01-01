function power(){
  if (backlight===undefined) backlight=optional(cls("SBBacklightController"),"sharedInstance");
  if (processInfo===undefined) processInfo=optional(cls("NSProcessInfo"),"processInfo");
  screen=!!(optional(backlight,"screenIsOn")??optional(backlight,"isScreenOn")??true);
  low=!!optional(processInfo,"isLowPowerModeEnabled");
  thermalPause=Number(optional(processInfo,"thermalState"))>=2;
}
function stop(){
  frameJob=null;
  if (!ui) return;
  if (ui.native) ui.sheet.layer().removeAnimationForKey_(KEY);
  ui.native=false;
  ui.motion=null;
}
