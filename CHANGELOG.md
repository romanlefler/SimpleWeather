
# v51.1.1

## Improvements

- Behind-the-scenes changes to comply with EGO's style rules

## Translations

- Russian (thanks Valetss)

# v51.1.0

## Features

- ICON THEMES: Choose any installed icon theme for the weather icons, or use the packaged icons
- NWS: New NWS Provider for locations in the USA with no sign-in required
- OPENWEATHERMAP 4.0: New OpenWeatherMap 4.0 provider, account required
- AIR QUALITY: Air Quality detail with a new unit setting to go with it
- COMPACT LAYOUT: A small pop-up layout showing the next five hours which looks similar to the existing notification bar's weather
- Option to use a different icon theme for the panel than the pop-up
- Separate symbolic icon toggle into two toggles: one for the panel and one for the pop-up
- Option to show the condition icon before or after the text in the panel (thanks Maduka Jayalath)
- Arrows option for wind direction
- Option to hide GNOME weather's widget in the date menu
- Preferences warn when the My Location provider can't find your location, like Geoclue on systems where it no longer works or when Location is turned off, and confirm when it works after changing providers

## Improvements

- Icon settings are now in their own Icons section, and Always Use Packaged Icons is now the Packaged option in the Icon Theme dropdown. This makes the menu significantly less confusing
- Pop-up shows a centered error message when there is no weather to show
- Wind speed and direction no longer has a comma unless direction is in degrees, like "SW 8 mph"
- The "Error!" text in the panel can now be translated
- Packaged icons in the panel are now the same size as other panel icons (thanks HofiOne)
- Fix subtitle for "Simplify Degree Label" option that suggested it did the opposite of what it does when Enabled
- Weather now refreshes as soon as the internet connection comes back instead of waiting for the next scheduled refresh
- Pop-up shows why My Location failed, like "No Internet", instead of a generic error
- Pop-up shows a more specific error than "Unknown Error" when a server sends an empty response
- OpenWeatherMap 3.0 is no longer listed as a weather provider (replaced by 4.0), but keeps working for anyone already using it. Both providers use the same key.
- Renamed the Nordic unit preset to Metric (m/s)
- Better unit and location guesses during first-time setup
- Missing details show a dash instead of 0
- Service down errors include the status code

## Bug Fixes

- Fixed Preferences menu freezing when changing the side of the panel (thanks HofiOne)
- Fixed Preferences menu crash caused by conflicts with other extensions (thanks HofiOne)
- Fixed blurry pop-up icons with some icon themes (thanks HofiOne)
- Fixed errors that could happen when disabling the extension during a weather refresh (thanks Maduka Jayalath)
- Fixed the extension setting itself up twice when disabled and re-enabled during first-time setup
- Fixed the first-time setup dialog staying open after the extension is disabled
- Fixed My Location still using the last found location after its provider is set to Disable
- Fixed My Location using the location from the previous provider until its next refresh after changing providers
- Fixed a My Location provider error, like being rate limited, breaking the weather until the next My Location refresh
- Fixed My Location showing "Error!" at startup instead of waiting for the internet to connect
- Fixed the panel indicator never appearing and My Location never updating when Geoclue can't find a location
- Fixed Geoclue showing "Error!" instead of retrying when it times out while offline
- Fixed OpenWeatherMap API key echoing to the system log (thanks Maduka Jayalath)
- Fixed sunrise/sunset countdown being wrong during polar day or night

## Translations

- Croatian (thanks drdrummie)
- Hungarian (thanks HofiOne)
- Italian

# v51.0.2

## Features

- GNOME 47 support

## Bug Fixes

- Fix crash on GNOME 51
- Fix pointer cursor showing up as a resize cursor on GNOME 46

# v51.0.1

## Bug Fixes

- Fix Preferences menu crash on GNOME 46
- Fix crash that could happen on specific builds where npm test was run without Make first

# v51.0.0

## Features

- LAYOUTS: Choose between the Default or Classic layout.
- CLASSIC LAYOUT: This layout mimics the OpenWeather Refined pop-up menu.
- FLEXIBLE DETAILS: Choose any number of details to show, or show none. Available for both layouts.
- New QWeather weather provider (account required; thanks chenxv399)
- Option to choose Nominatim, Open-Meteo, or QWeather as the location search provider
- New ip.sb provider for My Location

## Improvements

- Some widgets that may not have been freed before are now always freed on disable
- First-time run auto-configuration is now more performant
- Showing the countdown instead of time for the sunset/sunrise is now the default
- Every forecast column is now the same size so flipping forecasts does not change size
- Some settings have been rearranged in the menus
- Custom themes now have background box colors so they look more like the System theme
- Auto-config falls back to locale if it cannot connect to the location service
- ip.sb is now the default My Location provider
- Weather provider settings now explain each option and only show relevant credential fields
- QWeather credentials can be validated from settings
- Weather and location search attributions now link to provider websites
- Copied settings JSON no longer includes API keys or API hosts
- First-time setup in mainland China now selects a location search provider that is available there

## Bug Fixes

- Fixed stale resolver errors on system boot showing in pop-up
- Forecast now can cycle through all 3 pages instead of just 2
- Details are now arranged in a grid and are aligned by columns
- Fixed some weird spacing in custom themes
- The left box in the pop-up is no longer a modal dialog which on some GNOME themes looked odd
- Fixed Open-Meteo reporting absolute pressure instead of relative pressure
- Fixed locations at latitude 0 not being saved correctly

## Translations

- Chinese (thanks CreateCN)
- German (thanks Anexity)
- Hungarian (thanks SzAti69)
- Japanese (thanks hidenosuke)
- Portugese (thanks althaser)
- Russian (thanks Valetss)

# v50.1.0

## Features

- New OpenWeatherMap provider available to OpenWeatherMap subscribers (personal API key required)
- Link to map in Edit Location menu to view where your coordinates are

## Improvements

- Show carousel dots under forecast carousel in pop-up
- If provider responds with a server error the pop-up will indicate that

## Bug Fixes

- Fixed error that sometimes happened on disable (was invisible to user anyway)
- Fixed invisible error related to system clock setting

## Translations

- French (thanks Vincent Morel & Neo-29)
- German (thanks Romain Loutrel)
- Indonesian (thanks Fakhrul Rijal)
- Polish (thanks Krzysiek Zalewski)

# v50.0.0

## Features

- Support for GNOME 50
- New button to add a location by latitude/longitude instead of name search

## Improvements

- Format JSON settings dump from About menu (thanks @FrankDana)
- Several edit location menu improvements

## Translations

- Hungarian (thanks arckster)
- Indonesian (thanks Fakhrul Rijal)
- Russian (thanks Valetss)
- Turkish (thanks berkerozgur)

# v49.2.0

## Features

- Extension now shows "Error!" if no Internet instead of just showing nothing
- Retry button if you start without Internet or lose Internet at any point
- Option to still hide indicator instead of displaying "Error!"
- "Nordic" unit preset using speed in `m/s` that is selected by default in Nordic countries
- Option to adjust where menu appears relative to panel icon (thanks miyou379)
- Option to always show a refresh button

## Improvements

- Better place name formatting in location search results; works internationally

## Bug Fixes

- Fixed Light and Afterdark themes not changing buttons
- Fixed "0 min" sometimes being displayed on the sun countdown (now always shows "Now")
- Fixed a rare but possible crash if you start with Internet but then lose it
- Fixed an install target in the build Makefile that didn't honor $INSTALLBASE (thanks Grzegorz Szymaszek)

## Translations

- Chinese (thanks Davidasx)
- Czech (thanks lev741)
- Japanese (thanks hidenosuke)
- Polish (thanks Szymon Zielonka)
- Russian (thanks Valetss)

# v49.1.1

## Bug Fixes

- Fixes a Makefile bug where system-wide installations would fail
- For sure now fixes an error message that appeared if your locale ended with ".utf8" with no dashes

## Translations

- Dutch (thanks Ontrack16)
- Romanian (thanks Igor Sorocean)

# v49.1.0

## Improvements

- More clear coordinate format for editing a location
- Show error icon in panel on error
- Message telling you to manually configure if location detection fails

## Bug Fixes

- Fixes an error message that appeared if your locale ended with ".utf8" with no dashes

## Translations

- French (Neo-29)
- Hungarian (Adamyno)
- Japanese (hidenosuke)
- Korean (Jerry Hyun)
- Romanian (ygorigor)
- Turkish (Samo)

# v49.0.0

## Features

- GNOME 49 support
- Option to use packaged icons in panel
- Option to use symbolic or realistic icons

## Bug Fixes

- Crash on first launch with no Internet

## Translations

- Brazilian Portugese (thanks André Fernandes)
- Chinese (thanks JiaoxianDu)
- Dutch (thanks koenraad-verv)
- Japanese (thanks hidenosuke)
- Portugese (thanks André Fernandes)
- Russian (thanks Valetss)

# v48.2.0

## Features

- Option to show sun countdown instead of times in the pop-up
- Sun countdown detail

## Bug Fixes

- Fix some of pop-up not being translated
- Fix cardinal directions not being translated (thanks Davide Murtas)

## Translations

- Brazilian Portugese (thanks Alzemand)
- Bulgarian (thanks Lyubomir Vasilev)
- Chinese (thanks know-nothing-but-123)
- French (thanks Samuel St. Jean, mdouchin, & Neo-29)
- German (thanks Ahmet Ala)
- Indonesian (thanks Fakhrul Rijal)
- Italian (thanks Davide Murtas)
- Turkish (thanks Ahmet Ala)

# v48.1.0

## Features

- Support for GNOME 46
- Themes (choose between default, Light, Afterdark, and Immersive)
- Label in panel can show any weather detail
- Second available label in panel
- Show or hide the condition icon in panel
- Current weather details can be configured
- Configure where panel is shown in top bar
- Configure the location provider

## Improvements

- Change cloudy night icon to be more clear
- Credits dialog in About
- Use the word "Today" in the forecast
- Weather data copyright always shows current year
- Improve keyboard and mouse shortcuts in locations menus
- Pop-up shows which city it thinks you're in when set to My Location
- Better make script for packaging

## Bug Fixes

- Fix Mutter crash on some machines if Mutter couldn't find cursor when hovering the panel

## Translations

- German (thanks Ahmet Ala)
- Turkish (thanks Ahmet Ala)
