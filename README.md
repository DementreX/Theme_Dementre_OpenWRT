# Dementre — тема LuCI для OpenWrt

**Интерфейс управления роутером с адаптивным дизайном, мониторингом системы и интеграцией Zapret Manager.**

**Главная (текущая ветка)** · [OpenWrt 24.10](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-24) · [OpenWrt 25.12](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-25)

![LuCI](https://img.shields.io/badge/Interface-LuCI-64748b?style=flat-square) ![OpenWrt 24](https://img.shields.io/badge/OpenWrt-24.10-238636?style=flat-square) ![OpenWrt 25](https://img.shields.io/badge/OpenWrt-25.12-2563eb?style=flat-square)

## Выберите версию OpenWrt

| Прошивка | Пакет | Ветка и инструкция | Скачать |
| --- | --- | --- | --- |
| OpenWrt 24.10.x | IPK · opkg · 0.7.53-1 | [openwrt-24](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-24) | [![Скачать IPK](https://img.shields.io/badge/OpenWrt_24-Скачать_IPK-238636?style=for-the-badge)](https://raw.githubusercontent.com/DementreX/Theme_Dementre_OpenWRT/v0.7.53/packages/v0.7.53/luci-theme-dementre_0.7.53-1_all.ipk) |
| OpenWrt 25.12.x | APK · apk · 0.8.51-r1 | [openwrt-25](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-25) | [![Скачать APK](https://img.shields.io/badge/OpenWrt_25-Скачать_APK-2563eb?style=for-the-badge)](https://raw.githubusercontent.com/DementreX/Theme_Dementre_OpenWRT/openwrt-25/packages/apk/luci-theme-dementre-0.8.51-r1.apk) |

> [!IMPORTANT]
> Проверьте версию прошивки командой `cat /etc/openwrt_release`. IPK и APK не взаимозаменяемы. Совместимость с более новыми выпусками проверяйте отдельно.

## Скриншоты

### Интерфейс на компьютере

![Панель мониторинга Dementre на компьютере](docs/desktop.png)

### Мобильный интерфейс

<p align="center">
  <img src="docs/mobile.png" alt="Dementre на смартфоне" width="360">
</p>

Скриншоты демонстрируют интерфейс с тестовыми данными.

## Возможности темы

| Функция | Описание |
| --- | --- |
| Режим темы | [Светлая, тёмная или по времени суток](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/modes.png). Утром оформление светлеет, вечером темнеет по местному времени устройства. |
| [Настраиваемый дашборд](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/widgets.png) | Выбор и порядок пятнадцати виджетов для каждого браузера. |
| [Выбор служб](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/services.png) | Поиск по названию, состояние и фильтр выбранных служб. |
| [Сеть и службы](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/network.png) | Выбор адреса для ping, внешние IPv4 и IPv6, активные подключения и порты, выбранные службы. |
| [Температура](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/temperature.png) | График за пять минут, текущая температура и имя датчика. |
| [Карта домашней сети](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/home-map.png) | Клиенты Wi-Fi и другие известные устройства, IP, MAC, уровень сигнала и скорости канала при наличии данных. |
| Панель мониторинга | Модель роутера, версия прошивки, время работы, нагрузка, память, хранилище и сетевые интерфейсы. |
| Сетевые графики | Скорость приёма и передачи данных, автоматический и ручной выбор интерфейса, приостановка опроса. |
| Боковое меню | [Выбор служб и видимых пунктов](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/sidebar.png) для всех устройств или только для этого браузера. |
| Адаптивный дизайн | Удобная навигация на компьютерах и смартфонах, горизонтальная прокрутка вкладок и адаптивные таблицы. |
| Оформление плагинов | [Примеры](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-25#оформление-плагинов-luci) оформления карточек, вкладок, полей и переключателей в LuCI и Zapret Manager. |
| Zapret Manager | Закрепление отдельным пунктом или размещение в разделе «Службы», индикаторы состояния компонентов и установка менеджера с подтверждением администратора. |
| Настройки Dementre | Управление иконками подменю, индикаторами Zapret Manager и панелью мониторинга. |
| Жидкое стекло | [Блок на вкладке «Оформление»](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/glass.png) с предпросмотром и раздельной регулировкой прозрачности меню и панелей от 0 до 85%. По умолчанию выключено. |
| Идентификация температурных датчиков | Стабильные строки CPU/SoC, исключение подтверждённых дублей и определение диапазонов Wi-Fi по рабочей частоте или возможностям PHY (включая дробный формат MHz). |
| [Статистика](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/statistics.png) | 36 показателей системы, памяти, хранилища, WAN, LAN, Wi-Fi и модема. Фоновый сбор каждые 10 секунд, 1 или 5 минут, история до 30 дней и автоматическая очистка при нехватке ресурсов. |
| Два набора виджетов | 17 карточек мониторинга: графики и компактные индикаторы, общая раскладка на роутере для всех устройств. |
| Вкладка «Графика» | Фоны, цветовая гамма, кнопки, тумблеры и переключатели вариантов в отдельной вкладке настроек темы. |
| Сеть в реальном времени | RX/TX с интервалом от 250 мс до 5 секунд и настройкой анимации, накопленный трафик MB/GB, единицы Mbps/Kbps и MiB/GiB. |
| Частота обновления мониторинга | 0,5 / 1 / 2 / 3 секунды, сохранение выбора в браузере. |
| Глобальная стандартная палитра | Оригинальная схема Dementre независимо от фонового рисунка. |
| Три схемы цветов кнопок | Стандартная палитра Dementre, по фону или вручную. |
| Независимые цвета элементов управления | Цвета кнопок, тумблеров и переключателей с независимым автоматическим или ручным режимом. |
| Фоны и палитра | [Пятнадцать встроенных фонов](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/wallpapers.png) с предпросмотром. Действуют на странице входа и в LuCI, работают со стеклом и без него. |
| Нижний бар | В разделе «Dementre → Настройки темы → Оформление → Интерфейс» можно скрыть строку с версиями OpenWrt и LuCI, в том числе на экране входа. По умолчанию она видна. |
| [Стили](docs/styles.png) | В «Dementre → Настройки темы → Стили» выберите миниатюру для предпросмотра, затем нажмите «Сохранить и применить». Доступны Dementre, Windows 98, Mac OS 9, Windows XP Luna, Матрица, Янтарный терминал, Windows 11 Fluent, macOS Sonoma, Material You, Электронная бумага, Solarized, Synthwave, Nord, Dracula, Catppuccin, Gruvbox и три галактических стиля — «Андромеда», «Орбита» и «Горизонт событий». Стиль применяется к меню, формам, графикам и стандартным элементам приложений LuCI. Логотип и цвета состояний служб соответствуют выбранному стилю. Внешние сайты во фреймах и закрытые компоненты сохраняют собственное оформление. Для возврата к своей палитре выберите Dementre. |
| [Виджеты](docs/widgets.png) | В «Dementre → Настройки темы → Виджеты» выберите карточки и графики независимо друг от друга. Доступны «Пастель», «Графит», «Минимализм», AMOLED и «Терминал». Графики можно показать линиями, с заливкой, ступенями или с повышенным контрастом. По умолчанию оба параметра следуют стилю панели. Выбор сохраняется на роутере. |
| Фон стиля | У каждого из 19 стилей свой фон. Выберите другой или загрузите свой JPG, PNG или WebP до 15 МБ в «Графика → Фоны». Выбор запоминается для каждого стиля отдельно. Один загруженный файл доступен всем стилям и виден до входа в LuCI. |
| Анимация фона | В «Графика → Фоны» можно включить движение на 11 штатных фонах, включая все три галактических. По умолчанию выключено. Чтобы вернуть исходный рисунок после замены, выберите «Фон стиля». |
| Визуальные эффекты | Северное сияние, звёзды с метеорами, дождь, нейросеть, листопад, светлячки, потоки трафика, снегопад и сугробы. Все выключены по умолчанию. |
| Обновление темы | Проверка при входе, список изменений, установка с подтверждением и автоматическое обновление страницы. |
| Разграничение доступа | Отдельные права LuCI для настроек, загрузки и установки обновлений. |

## Совместимость

Тема не содержит машинного кода. Для работы необходимы совместимые LuCI и зависимости соответствующей версии OpenWrt. Наличие модели в каталоге не гарантирует работу на каждом устройстве.

| OpenWrt | Документация | Каталог оборудования |
| --- | --- | --- |
| 24.10.x | [Установка и настройка](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-24#установка) | [OpenWrt 24.10.8](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-24/docs/openwrt-24.10.8.csv) |
| 25.12.x | [Установка и настройка](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-25#установка-по-ssh) | [OpenWrt 25.12.6](https://github.com/DementreX/Theme_Dementre_OpenWRT/blob/openwrt-25/docs/openwrt-25.12.6.csv) |

[Официальная таблица оборудования OpenWrt](https://openwrt.org/toh/start) · [Селектор прошивок](https://firmware-selector.openwrt.org/)

## Установка и обновление

Выберите ветку, соответствующую версии вашей прошивки. В каждой ветке находятся подробные инструкции по установке, обновлению, настройке, возврату к Bootstrap и сборке пакета.

- [OpenWrt 24.10 — инструкция IPK](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-24)
- [OpenWrt 25.12 — инструкция APK](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-25)

После установки выберите Dementre в LuCI: **Система → Система → Язык и стиль**. При входе LuCI предложит установить новую версию или отложить обновление. Если автоматическая проверка ещё недоступна, откройте **Dementre → Обновление темы → Проверить обновления**, нажмите **Обновить** и после установки обновите страницу.

## Разработка и обратная связь

- [Ветка openwrt-24](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-24) — версия с opkg.
- [Ветка openwrt-25](https://github.com/DementreX/Theme_Dementre_OpenWRT/tree/openwrt-25) — версия с apk.
- [Релизы](https://github.com/DementreX/Theme_Dementre_OpenWRT/releases) — опубликованные выпуски.
- [Сообщить об ошибке или предложить улучшение](https://github.com/DementreX/Theme_Dementre_OpenWRT/issues).

При сообщении об ошибке укажите модель роутера, версию OpenWrt, версию темы и описание проблемы.
